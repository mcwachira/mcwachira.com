import "server-only";

import matter from "gray-matter";
import { getAdminClient } from "@/integrations/supabase/admin";
import { getApiBaseUrl, getHeaders, getRepoConfig, type WritingRepoConfig } from "./config";
import { calculateReadingTime, parseMarkdown } from "./parse";
import { validateFrontmatter, type ArticleFormat, type ArticleFrontmatter } from "./types";

export type WritingAdminPost = {
    slug: string;
    path: string;
    sha: string;
    format: ArticleFormat;
    frontmatter: ArticleFrontmatter;
    body: string;
    extraFrontmatter?: Record<string, unknown>;
};

export type WritingPostInput = {
    title: string;
    slug: string;
    description: string;
    date: string;
    updatedAt: string;
    tags: string[];
    published: boolean;
    coverImage: string;
    category: string;
    readTime: string;
    seoTitle: string;
    seoDescription: string;
    body: string;
    format: ArticleFormat;
};

export class WritingAdminError extends Error {
    constructor(
        message: string,
        public readonly code: "CONFIGURATION" | "PERMISSION" | "CONFLICT" | "NOT_FOUND" | "RATE_LIMITED" | "UPSTREAM" | "VALIDATION",
    ) {
        super(message);
        this.name = "WritingAdminError";
    }
}

type GitHubFile = { name: string; path: string; sha: string; type: string };
type GitHubContents = { content?: string; encoding?: string; sha?: string; path?: string };
const knownFrontmatter = new Set(["title", "slug", "description", "date", "updatedAt", "tags", "published", "coverImage", "category", "readTime", "seoTitle", "seoDescription"]);

function unknownFrontmatter(data: Record<string, unknown>) {
    return Object.fromEntries(Object.entries(data).filter(([key]) => !knownFrontmatter.has(key)));
}

function configuration(): WritingRepoConfig {
    const config = getRepoConfig();
    if (!config) {
        throw new WritingAdminError("Configure WRITING_REPO_OWNER and WRITING_REPO_NAME before managing GitHub articles.", "CONFIGURATION");
    }
    return config;
}

function requireWriteToken(config: WritingRepoConfig) {
    if (!config.token?.trim()) {
        throw new WritingAdminError("GitHub article editing requires a server-only GITHUB_TOKEN with Contents write permission for the configured repository and branch.", "CONFIGURATION");
    }
}

function apiPath(path: string) {
    return path.split("/").map(encodeURIComponent).join("/");
}

function classifyResponse(response: Response): WritingAdminError {
    if (response.status === 401 || response.status === 403) {
        const rateRemaining = response.headers.get("x-ratelimit-remaining");
        if (response.status === 403 && rateRemaining === "0") {
            return new WritingAdminError("GitHub rate limit reached. Wait for the reset window and retry.", "RATE_LIMITED");
        }
        return new WritingAdminError("GitHub denied access. Check the server token, repository access, and Contents permissions.", "PERMISSION");
    }
    if (response.status === 404) {
        return new WritingAdminError("The configured writing repository, branch, or article path was not found. Check repository settings and permissions.", "NOT_FOUND");
    }
    if (response.status === 409) {
        return new WritingAdminError("The GitHub article changed or conflicts with the requested write. Reload the article before trying again.", "CONFLICT");
    }
    if (response.status === 422) {
        return new WritingAdminError("GitHub rejected the article write as invalid or blocked by repository rules (HTTP 422). Check the configured branch and repository rules; no change was confirmed.", "UPSTREAM");
    }
    if (response.status === 429) {
        return new WritingAdminError("GitHub rate limit reached. Wait and retry.", "RATE_LIMITED");
    }
    return new WritingAdminError(`GitHub rejected the article operation (HTTP ${response.status}).`, "UPSTREAM");
}

async function request(config: WritingRepoConfig, path: string, init?: RequestInit): Promise<Response> {
    let response: Response;
    try {
        response = await fetch(`${getApiBaseUrl(config)}/${path}`, {
            ...init,
            headers: {
                ...getHeaders(config),
                Accept: "application/vnd.github+json",
                ...(init?.headers ?? {}),
            },
            cache: "no-store",
            signal: AbortSignal.timeout(15000),
        });
    } catch {
        throw new WritingAdminError("GitHub could not be reached. No repository change was confirmed.", "UPSTREAM");
    }
    if (!response.ok) throw classifyResponse(response);
    return response;
}

async function repositoryFiles(config: WritingRepoConfig): Promise<GitHubFile[]> {
    const files: GitHubFile[] = [];
    for (let page = 1; page <= 20; page += 1) {
        const response = await request(config, `contents/posts?ref=${encodeURIComponent(config.branch)}&per_page=100&page=${page}`);
        const json: unknown = await response.json();
        if (!Array.isArray(json)) {
            throw new WritingAdminError("GitHub returned an invalid posts directory listing.", "UPSTREAM");
        }
        const batch = json.filter((item): item is GitHubFile => Boolean(
            item && typeof item === "object" &&
            (item as GitHubFile).type === "file" &&
            typeof (item as GitHubFile).name === "string" &&
            typeof (item as GitHubFile).path === "string" &&
            typeof (item as GitHubFile).sha === "string" &&
            /\.(?:md|mdx)$/i.test((item as GitHubFile).name),
        ));
        files.push(...batch);
        if (json.length < 100) return files;
    }
    throw new WritingAdminError("The GitHub posts directory exceeds the supported listing size.", "UPSTREAM");
}

async function readFile(config: WritingRepoConfig, file: GitHubFile): Promise<WritingAdminPost | null> {
    const response = await request(config, `contents/${apiPath(file.path)}?ref=${encodeURIComponent(config.branch)}`);
    const json = await response.json() as GitHubContents;
    if (json.encoding !== "base64" || typeof json.content !== "string" || typeof json.sha !== "string") {
        throw new WritingAdminError(`GitHub returned incomplete content for ${file.name}.`, "UPSTREAM");
    }
    const markdown = Buffer.from(json.content.replace(/\s/g, ""), "base64").toString("utf8");
    try {
        const parsed = parseMarkdown(markdown, file.name.toLowerCase().endsWith(".mdx") ? "mdx" : "markdown", file.name);
        const raw = matter(markdown, { engines: { javascript: () => { throw new Error("Executable frontmatter is unsupported."); }, js: () => { throw new Error("Executable frontmatter is unsupported."); } } });
        return {
            slug: parsed.frontmatter.slug,
            path: file.path,
            sha: json.sha,
            format: parsed.format,
            frontmatter: parsed.frontmatter,
            body: parsed.content,
            extraFrontmatter: unknownFrontmatter(raw.data),
        };
    } catch {
        // Invalid or unpublished frontmatter remains available for correction in the editor.
        try {
            const parsed = matter(markdown, { engines: { javascript: () => { throw new Error("Executable frontmatter is unsupported."); }, js: () => { throw new Error("Executable frontmatter is unsupported."); } } });
            const rawSlug = typeof parsed.data.slug === "string" ? parsed.data.slug : file.name.replace(/\.(?:md|mdx)$/i, "");
            if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(rawSlug)) return null;
            const frontmatter = {
                title: typeof parsed.data.title === "string" ? parsed.data.title : "",
                slug: rawSlug,
                description: typeof parsed.data.description === "string" ? parsed.data.description : "",
                date: parsed.data.date instanceof Date ? parsed.data.date.toISOString() : typeof parsed.data.date === "string" ? parsed.data.date : "",
                updatedAt: typeof parsed.data.updatedAt === "string" ? parsed.data.updatedAt : undefined,
                tags: Array.isArray(parsed.data.tags) ? parsed.data.tags.filter((tag: unknown): tag is string => typeof tag === "string") : [],
                published: parsed.data.published === true,
                coverImage: typeof parsed.data.coverImage === "string" ? parsed.data.coverImage : typeof parsed.data.image === "string" ? parsed.data.image : undefined,
                category: typeof parsed.data.category === "string" ? parsed.data.category : undefined,
                readTime: typeof parsed.data.readTime === "string" ? parsed.data.readTime : typeof parsed.data.timeToRead === "string" ? parsed.data.timeToRead : undefined,
                seoTitle: typeof parsed.data.seoTitle === "string" ? parsed.data.seoTitle : undefined,
                seoDescription: typeof parsed.data.seoDescription === "string" ? parsed.data.seoDescription : undefined,
            } satisfies ArticleFrontmatter;
            return { slug: rawSlug, path: file.path, sha: json.sha, format: file.name.toLowerCase().endsWith(".mdx") ? "mdx" : "markdown", frontmatter, body: String(parsed.content).trim(), extraFrontmatter: unknownFrontmatter(parsed.data) };
        } catch {
            return null;
        }
    }
}

async function allPosts(config: WritingRepoConfig) {
    const files = await repositoryFiles(config);
    const result = await Promise.all(files.map(file => readFile(config, file)));
    const posts = result.filter((item): item is WritingAdminPost => item !== null);
    const seen = new Set<string>();
    for (const post of posts) {
        if (seen.has(post.slug)) throw new WritingAdminError(`Duplicate article slug “${post.slug}” exists in the GitHub repository. Resolve it before editing.`, "CONFLICT");
        seen.add(post.slug);
    }
    return posts.sort((a, b) => (b.frontmatter.date || "").localeCompare(a.frontmatter.date || "") || a.slug.localeCompare(b.slug));
}

export async function listWritingPosts(): Promise<WritingAdminPost[]> {
    await getAdminClient();
    return allPosts(configuration());
}

export async function getWritingPost(slug: string): Promise<WritingAdminPost | null> {
    await getAdminClient();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 180) {
        throw new WritingAdminError("Invalid article slug.", "VALIDATION");
    }
    return (await allPosts(configuration())).find(post => post.slug === slug) ?? null;
}

function validateInput(input: WritingPostInput): { frontmatter: ArticleFrontmatter; body: string; format: ArticleFormat } {
    if (!input || typeof input !== "object") throw new WritingAdminError("Invalid article data.", "VALIDATION");
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug) || input.slug.length > 180) throw new WritingAdminError("Slug must use lowercase letters, numbers, and hyphens.", "VALIDATION");
    if (typeof input.title !== "string" || !input.title.trim()) throw new WritingAdminError("Article title is required.", "VALIDATION");
    if (typeof input.description !== "string") throw new WritingAdminError("Article description is required.", "VALIDATION");
    if (!Array.isArray(input.tags) || !input.tags.every(tag => typeof tag === "string")) throw new WritingAdminError("Tags must be a list of text values.", "VALIDATION");
    if (typeof input.published !== "boolean") throw new WritingAdminError("Publication status is invalid.", "VALIDATION");
    if (typeof input.body !== "string" || input.body.length > 900_000) throw new WritingAdminError("Article body must be text under 900 KB.", "VALIDATION");
    if (input.format !== "markdown" && input.format !== "mdx") throw new WritingAdminError("Choose Markdown or restricted MDX.", "VALIDATION");
    const frontmatter = {
        title: input.title.trim(), slug: input.slug.trim(), description: input.description.trim(),
        date: input.date.trim(), updatedAt: input.updatedAt.trim() || undefined,
        tags: input.tags.map(tag => tag.trim()).filter(Boolean), published: input.published,
        coverImage: input.coverImage.trim() || undefined, category: input.category.trim() || undefined,
        readTime: input.readTime.trim() || calculateReadingTime(input.body),
        seoTitle: input.seoTitle.trim() || undefined, seoDescription: input.seoDescription.trim() || undefined,
    };
    try {
        return { frontmatter: validateFrontmatter(frontmatter), body: input.body.trim(), format: input.format };
    } catch (error) {
        throw new WritingAdminError(error instanceof Error ? error.message : "Invalid article frontmatter.", "VALIDATION");
    }
}

function serialize(frontmatter: ArticleFrontmatter, body: string, extraFrontmatter: Record<string, unknown> = {}) {
    const cleanFrontmatter = Object.fromEntries(
        Object.entries({ ...extraFrontmatter, ...frontmatter }).filter(([, value]) => value !== undefined),
    );
    return matter.stringify(body ? `${body}\n` : "", cleanFrontmatter);
}

function validatePath(path: string) {
    if (!/^posts\/[a-z0-9]+(?:-[a-z0-9]+)*\.(?:md|mdx)$/i.test(path) || path.includes("..")) {
        throw new WritingAdminError("Article path is outside the configured posts directory.", "VALIDATION");
    }
}

async function writeFile(config: WritingRepoConfig, path: string, markdown: string, sha: string | undefined, message: string) {
    validatePath(path);
    const response = await request(config, `contents/${apiPath(path)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, content: Buffer.from(markdown, "utf8").toString("base64"), branch: config.branch, ...(sha ? { sha } : {}) }),
    });
    const result = await response.json() as {
        content?: { sha?: string };
        commit?: { sha?: string; html_url?: string };
    };
    return {
        sha: result.content?.sha ?? "",
        commitSha: result.commit?.sha,
        commitUrl: typeof result.commit?.html_url === "string" ? result.commit.html_url : undefined,
    };
}

export async function saveWritingPost(input: WritingPostInput & { id?: string; expectedSha?: string }) {
    await getAdminClient();
    const config = configuration();
    requireWriteToken(config);
    const { frontmatter, body, format } = validateInput(input);
    const extension = format === "mdx" ? "mdx" : "md";
    let path = `posts/${frontmatter.slug}.${extension}`;
    let sha: string | undefined;
    let previousSlug: string | undefined;
    let wasPublished = false;
    let extraFrontmatter: Record<string, unknown> = {};
    const posts = await allPosts(config);
    if (input.id) {
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.id)) throw new WritingAdminError("Invalid existing article slug.", "VALIDATION");
        const existing = posts.find(post => post.slug === input.id);
        if (!existing) throw new WritingAdminError("Article was not found in the configured GitHub branch.", "NOT_FOUND");
        if (!input.expectedSha) throw new WritingAdminError("Reload this article before saving so its current GitHub revision can be checked.", "CONFLICT");
        if (existing.sha !== input.expectedSha) throw new WritingAdminError("This article changed on GitHub after you opened it. Reload it and reapply your edits.", "CONFLICT");
        if (posts.some(post => post.slug === frontmatter.slug && post.slug !== existing.slug)) throw new WritingAdminError(`Another GitHub article already uses the slug “${frontmatter.slug}”.`, "CONFLICT");
        previousSlug = existing.slug;
        wasPublished = existing.frontmatter.published;
        if ((existing.format === "mdx" ? "mdx" : "markdown") !== format) {
            throw new WritingAdminError("Keep the existing Markdown/MDX file format when editing an article.", "VALIDATION");
        }
        extraFrontmatter = existing.extraFrontmatter ?? {};
        path = existing.path;
        sha = existing.sha;
        const sameFrontmatter = JSON.stringify(existing.frontmatter) === JSON.stringify(frontmatter);
        if (sameFrontmatter && existing.body.trim() === body) {
            return { slug: frontmatter.slug, previousSlug, wasPublished, sha: existing.sha, changed: false };
        }
    } else {
        const existing = posts.find(post => post.slug === frontmatter.slug);
        if (existing) throw new WritingAdminError("An article with this slug already exists. Open it from the list to edit it.", "CONFLICT");
    }
    const markdown = serialize(frontmatter, body, extraFrontmatter);
    const commitAction = input.id ? "update" : "create";
    const commit = await writeFile(config, path, markdown, sha, `content(posts): ${commitAction} ${frontmatter.slug}`);
    if (!commit.sha) throw new WritingAdminError("GitHub accepted the write but did not return the new file revision. Reload the article before editing again.", "UPSTREAM");
    return { slug: frontmatter.slug, previousSlug, wasPublished, sha: commit.sha, changed: true, ...(commit.commitSha ? { commitSha: commit.commitSha } : {}), ...(commit.commitUrl ? { commitUrl: commit.commitUrl } : {}) };
}

export async function deleteWritingPost(input: { slug: string; expectedSha: string }) {
    await getAdminClient();
    const config = configuration();
    requireWriteToken(config);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug) || !input.expectedSha) throw new WritingAdminError("Reload this article before deleting it.", "CONFLICT");
    const existing = (await allPosts(config)).find(post => post.slug === input.slug);
    if (!existing) throw new WritingAdminError("Article was not found in the configured GitHub branch.", "NOT_FOUND");
    if (existing.sha !== input.expectedSha) throw new WritingAdminError("This article changed on GitHub after you opened it. Reload before deleting it.", "CONFLICT");
    validatePath(existing.path);
    await request(config, `contents/${apiPath(existing.path)}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: `content(posts): delete ${existing.slug}`, sha: existing.sha, branch: config.branch }),
    });
    return { slug: existing.slug, wasPublished: existing.frontmatter.published };
}
