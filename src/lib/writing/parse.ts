import "server-only";

import matter from "gray-matter";
import { validateFrontmatter, type ArticleFrontmatter, type ArticleFormat } from "./types";

export interface ParsedMarkdown {
    frontmatter: ArticleFrontmatter;
    content: string;
    format: ArticleFormat;
}

function normalizeLegacySingleQuotedYaml(markdown: string): string {
    const block = markdown.match(/^(---[^\S\r\n]*\r?\n)([\s\S]*?)(\r?\n---[^\S\r\n]*(?:\r?\n|$))/);
    if (!block) return markdown;
    const normalized = block[2].split(/\r?\n/).map((line) => {
        const colon = line.indexOf(":");
        if (colon < 0) return line;
        const value = line.slice(colon + 1).trim();
        if (!value.startsWith("'") || !value.endsWith("'")) return line;
        return line.replace(/\\'/g, "''");
    }).join("\n");
    return `${block[1]}${normalized}${block[3]}${markdown.slice(block[0].length)}`;
}

export function parseMarkdown(markdown: string, format: ArticleFormat, filename?: string): ParsedMarkdown {
    // gray-matter also ships an eval-based JavaScript frontmatter engine.
    const rejectExecutableFrontmatter = () => {
        throw new Error("Executable frontmatter is not supported.");
    };
    const { data, content } = matter(normalizeLegacySingleQuotedYaml(markdown), {
        engines: { javascript: rejectExecutableFrontmatter, js: rejectExecutableFrontmatter },
    });

    // Transform frontmatter to match expected schema
    const transformed = transformFrontmatter(data, filename);

    const validated = validateFrontmatter(transformed);

    return {
        frontmatter: validated,
        content: content.trim(),
        format,
    };
}

function transformFrontmatter(data: Record<string, unknown>, filename?: string): Record<string, unknown> {
    const result = { ...data };

    // YAML parses unquoted ISO dates into Date instances.
    for (const key of ["date", "updatedAt"]) {
        if (result[key] instanceof Date) result[key] = result[key].toISOString();
    }

    // Derive slug from filename if not present
    if (!result.slug && filename) {
        const baseName = filename.replace(/\.(md|mdx)$/i, "");
        result.slug = baseName.toLowerCase();
    }

    // Map timeToRead -> readTime
    if (result.timeToRead && !result.readTime) {
        result.readTime = typeof result.timeToRead === "number"
            ? `${result.timeToRead} min read`
            : result.timeToRead;
    }
    if (typeof result.readTime === "number") {
        result.readTime = `${result.readTime} min read`;
    }

    // Map image -> coverImage
    if (result.image && !result.coverImage) {
        result.coverImage = result.image;
    }

    // Default tags to empty array
    if (!result.tags) {
        result.tags = [];
    }

    // Default published to false for safety (articles must explicitly opt-in)
    if (result.published === undefined) {
        result.published = false;
    }

    return result;
}

export function extractExcerpt(content: string, maxLength: number = 200): string {
    const plainText = content
        .replace(/^#{1,6}\s+.*$/gm, "")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/!\[([^\]]*)\]\([^)]+\)/g, "")
        .replace(/`([^`]+)`/g, "$1")
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/\*([^*]+)\*/g, "$1")
        .replace(/^>\s*/gm, "")
        .replace(/^\s*[-*+]\s+/gm, "")
        .replace(/^\s*\d+\.\s+/gm, "")
        .trim();

    if (plainText.length <= maxLength) {
        return plainText;
    }

    const truncated = plainText.slice(0, maxLength);
    const lastSpace = truncated.lastIndexOf(" ");

    return lastSpace > 0
        ? truncated.slice(0, lastSpace) + "..."
        : truncated + "...";
}

export function calculateReadingTime(content: string): string {
    const wordsPerMinute = 220;
    const wordCount = content.trim().split(/\s+/).filter(Boolean).length;
    const minutes = Math.max(1, Math.round(wordCount / wordsPerMinute));
    return `${minutes} min read`;
}

export function detectFormat(filename: string): ArticleFormat {
    const lower = filename.toLowerCase();
    if (lower.endsWith(".mdx")) return "mdx";
    if (lower.endsWith(".md")) return "markdown";
    return "markdown";
}
