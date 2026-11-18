import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { getRepoConfig, getRawBaseUrl, getApiBaseUrl, getHeaders } from "./config";
import { parseMarkdown, calculateReadingTime, detectFormat } from "./parse";
import type { Article, ArticleSummary } from "./types";
import { GitHubContentError } from "./errors";

async function githubRequest(url: string, headers: HeadersInit): Promise<Response> {
    try {
        const response = await fetch(url, { headers, signal: AbortSignal.timeout(15000), cache: "no-store" });
        if (response.ok) return response;
        const status = response.status;
        const code = status === 404 ? "NOT_FOUND"
            : status === 429 || (status === 403 && response.headers.get("x-ratelimit-remaining") === "0") ? "RATE_LIMITED"
            : status === 401 || status === 403 ? "AUTH_ERROR" : "UPSTREAM_ERROR";
        throw new GitHubContentError(`GitHub content request failed (${status}).`, code, status);
    } catch (error) {
        if (error instanceof GitHubContentError) throw error;
        throw new GitHubContentError("GitHub content could not be reached.", "NETWORK_ERROR");
    }
}

async function loadPublishedArticles(): Promise<Article[]> {
    "use cache";
    cacheLife("hours");
    cacheTag("writing-articles");
    const config = getRepoConfig();
    if (!config) return [];

    const contentsUrl = `${getApiBaseUrl(config)}/contents/posts`;
    const ref = `?ref=${encodeURIComponent(config.branch)}`;
    const response = await githubRequest(contentsUrl + ref, getHeaders(config));
    const files: unknown = await response.json();
    if (!Array.isArray(files)) throw new GitHubContentError("Invalid GitHub file listing.", "UPSTREAM_ERROR");
    const names = files.flatMap((file: unknown) => {
        if (!file || typeof file !== "object") return [];
        const entry = file as Record<string, unknown>;
        return entry.type === "file" && typeof entry.name === "string" && /\.(md|mdx)$/i.test(entry.name)
            ? [entry.name] : [];
    });
    const articles: Article[] = [];
    for (let offset = 0; offset < names.length; offset += 4) {
        const batch = await Promise.all(names.slice(offset, offset + 4).map(async filename => {
            const path = encodeURIComponent(filename);
            const url = config.token ? `${contentsUrl}/${path}${ref}` : `${getRawBaseUrl(config)}/posts/${path}`;
            let markdown: string;
            try {
                const file = await githubRequest(url, { ...getHeaders(config), Accept: "application/vnd.github.raw+json" });
                markdown = await file.text();
            } catch (error) {
                if (error instanceof GitHubContentError && error.code === "NOT_FOUND") return null;
                throw error;
            }
            try {
                if (markdown.length > 1_000_000) throw new Error("Article exceeds size limit.");
                const format = detectFormat(filename);
                const { frontmatter, content } = parseMarkdown(markdown, format, filename);
                if (!frontmatter.published) return null;
                return { frontmatter, content, html: "", readingTime: frontmatter.readTime ?? calculateReadingTime(content), format };
            } catch {
                console.error(`Skipping invalid article: ${filename}`);
                return null;
            }
        }));
        for (const article of batch) {
            if (!article) continue;
            if (articles.some(item => item.frontmatter.slug === article.frontmatter.slug)) {
                console.error(`Skipping duplicate article slug: ${article.frontmatter.slug}`);
                continue;
            }
            articles.push(article);
        }
    }
    return articles.sort((a, b) => Date.parse(b.frontmatter.date) - Date.parse(a.frontmatter.date));
}

export async function getAllArticles(): Promise<ArticleSummary[]> {
    return (await loadPublishedArticles()).map(({ frontmatter, format, readingTime }) => ({
        ...frontmatter, category: frontmatter.category ?? "General", readTime: readingTime, format,
    }));
}

export async function getArticleBySlug(slug: string): Promise<Article | null> {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 180) return null;
    return (await loadPublishedArticles()).find(article => article.frontmatter.slug === slug) ?? null;
}

export async function getPublishedArticleSlugs(): Promise<string[]> {
    return (await getAllArticles()).map(article => article.slug);
}
