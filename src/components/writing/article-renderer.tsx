import "server-only";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { compileMDX } from "next-mdx-remote/rsc";
import { restrictMdx } from "@/lib/writing/safe-mdx";
import { ArticleContentFallback, mdxComponents, type MDXComponents } from "./mdx-components";

interface ArticleRendererProps {
    content: string;
    format: "markdown" | "mdx";
    components?: MDXComponents;
}

export async function ArticleRenderer({ content, format, components }: ArticleRendererProps) {
    const merged = { ...mdxComponents, ...components };
    if (format === "mdx") {
        try {
            const { content: rendered } = await compileMDX({
                source: content,
                components: merged,
                options: { blockJS: true, blockDangerousJS: true, mdxOptions: { remarkPlugins: [remarkGfm, restrictMdx] } },
            });
            return rendered;
        } catch {
            console.error("An article contains malformed or unsupported MDX.");
            return <ArticleContentFallback />;
        }
    }
    return <ReactMarkdown skipHtml remarkPlugins={[remarkGfm]} components={merged}>{content}</ReactMarkdown>;
}

export const ArticleRendererServer = ArticleRenderer;
