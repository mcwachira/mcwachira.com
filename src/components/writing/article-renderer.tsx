import "server-only";

import { cacheLife } from "next/cache";
import { MarkdownAsync } from "react-markdown";
import remarkGfm from "remark-gfm";
import { compileMDX } from "next-mdx-remote/rsc";
import { restrictMdx } from "@/lib/writing/safe-mdx";
import { prepareArticleHighlighter } from "@/lib/writing/shiki";
import { rehypeShiki } from "@/lib/writing/rehype-shiki";
import { ArticleContentFallback, createArticleHeadingComponents, mdxComponents, type MDXComponents } from "./mdx-components";

interface ArticleRendererProps {
    content: string;
    format: "markdown" | "mdx";
    components?: MDXComponents;
}

export async function ArticleRenderer({ content, format, components }: ArticleRendererProps) {
    "use cache";
    cacheLife("hours");
    try {
        await prepareArticleHighlighter();
    } catch {
        // Rendering continues with escaped plain-text code blocks if Shiki cannot initialize.
    }
    const merged = { ...mdxComponents, ...createArticleHeadingComponents(), ...components };
    if (format === "mdx") {
        try {
            const { content: rendered } = await compileMDX({
                source: content,
                components: merged,
                options: { blockJS: true, blockDangerousJS: true, mdxOptions: { remarkPlugins: [remarkGfm, restrictMdx], rehypePlugins: [rehypeShiki] } },
            });
            return rendered;
        } catch {
            console.error("An article contains malformed or unsupported MDX.");
            return <ArticleContentFallback />;
        }
    }
    return await MarkdownAsync({ skipHtml: true, remarkPlugins: [remarkGfm], rehypePlugins: [rehypeShiki], components: merged, children: content });
}

export const ArticleRendererServer = ArticleRenderer;
