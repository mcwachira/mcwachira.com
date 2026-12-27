import * as React from "react";
import { CodeBlockCopyButton } from "@/components/ui/code-block";
import { hasValidMdxComponentProps } from "@/lib/writing/safe-mdx";
import { headingId } from "@/lib/writing/article-headings";
import { highlightedCodeHtml } from "@/lib/writing/shiki";

export function ArticleContentFallback() {
    return <p role="status">This article cannot be displayed right now. Please explore the other notes.</p>;
}

export function ArticleContentLoading() {
    return <p role="status" aria-busy="true">Loading article…</p>;
}

interface CalloutProps {
    type: "note" | "warning" | "tip" | "danger";
    title?: string;
    children: React.ReactNode;
}

export function Callout({ type = "note", title, children }: CalloutProps) {
    if (!hasValidMdxComponentProps("Callout", { type, title })) return <ArticleContentFallback />;

    const styles: Record<string, string> = {
        note: "border-accent bg-muted text-foreground",
        warning: "border-amber-600 bg-muted text-foreground dark:border-amber-300",
        tip: "border-accent bg-muted text-foreground",
        danger: "border-destructive bg-muted text-foreground",
    };

    const icons: Record<string, React.ReactNode> = {
        note: <InfoIcon />,
        warning: <AlertIcon />,
        tip: <LightbulbIcon />,
        danger: <AlertTriangleIcon />,
    };

    return (
        <div
            className={`edge border-l-4 p-4 my-4 ${styles[type]} text-sm`}
            role="note"
            aria-label={type}
        >
            <div className="flex gap-3">
                <span className="shrink-0" aria-hidden="true">
                    {icons[type]}
                </span>
                <div className="flex-1">
                    {title && (
                        <p className="font-semibold mb-1">{title}</p>
                    )}
                    <div className="prose prose-sm m-0">{children}</div>
                </div>
            </div>
        </div>
    );
}

function InfoIcon() {
    return (
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <path d="M12 16v-4" />
            <path d="M12 8h.01" />
        </svg>
    );
}

function AlertIcon() {
    return (
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            <line x1="12" x2="12" y1="9" y2="13" />
            <line x1="12" x2="12.01" y1="17" y2="17" />
        </svg>
    );
}

function LightbulbIcon() {
    return (
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18 11c0 2.5-1 4.9-2 6.8" />
            <path d="M6 11c0 2.5 1 4.9 2 6.8" />
            <path d="M12 2a6 6 0 0 1 6 6v5" />
            <path d="M12 22v-2" />
            <path d="M12 2a6 6 0 0 0-6 6v5" />
            <path d="M8 14v2" />
            <path d="M16 14v2" />
        </svg>
    );
}

function AlertTriangleIcon() {
    return (
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            <line x1="12" x2="12" y1="9" y2="13" />
            <line x1="12" x2="12.01" y1="17" y2="17" />
        </svg>
    );
}

interface CodeExampleProps {
    language?: string;
    title?: string;
    children: string;
    filename?: string;
}

export function CodeExample({ language, title, children, filename }: CodeExampleProps) {
    if (!hasValidMdxComponentProps("CodeExample", { language, title, filename })) return <ArticleContentFallback />;
    const source = children.replace(/^\n/, "").replace(/\n$/, "");
    const label = language?.trim() || "Text";

    return (
        <div className="article-code-frame my-6 overflow-hidden" data-code-language={language?.toLowerCase() || "text"}>
            <div className="article-code-header">
                <span className="article-code-label">{filename || title || label}</span>
                <div className="flex shrink-0 items-center gap-2">
                    {(filename || title) && <span className="article-code-label">{label}</span>}
                    <CodeBlockCopyButton value={source} size="sm" variant="outline" title="Copy code" />
                </div>
            </div>
            <div
                className="overflow-x-auto"
                dangerouslySetInnerHTML={{ __html: highlightedCodeHtml(source, language) }}
            />
        </div>
    );
}

interface ImageWithCaptionProps {
    src: string;
    alt: string;
    caption?: string;
    width?: number;
    height?: number;
}

export function ImageWithCaption({ src, alt, caption, width, height }: ImageWithCaptionProps) {
    if (!hasValidMdxComponentProps("ImageWithCaption", { src, alt, caption, width, height })) return <ArticleContentFallback />;

    return (
        <figure className="my-6">
            <div className="edge overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                    src={src}
                    alt={alt || ""}
                    width={width}
                    height={height}
                    className="w-full h-auto"
                    loading="lazy"
                />
            </div>
            {caption && (
                <figcaption className="mt-2 text-center text-sm text-muted-foreground font-mono">
                    {caption}
                </figcaption>
            )}
        </figure>
    );
}

interface YouTubeEmbedProps {
    videoId: string;
    title?: string;
}

export function YouTubeEmbed({ videoId, title }: YouTubeEmbedProps) {
    if (!hasValidMdxComponentProps("YouTubeEmbed", { videoId, title })) return <ArticleContentFallback />;

    return (
        <div className="my-6 aspect-video w-full max-w-4xl mx-auto">
            <iframe
                src={`https://www.youtube.com/embed/${videoId}`}
                title={title || "YouTube video"}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="w-full h-full edge"
            />
        </div>
    );
}

interface ComparisonTableProps {
    headers: string[];
    rows: (string | number)[][];
    caption?: string;
}

export function ComparisonTable({ headers = [], rows = [], caption }: ComparisonTableProps) {
    if (!hasValidMdxComponentProps("ComparisonTable", { headers, rows, caption })) return <ArticleContentFallback />;

    return (
        <div className="my-6 overflow-x-auto">
            <table className="w-full border-collapse">
                {caption && <caption className="mb-2 text-sm text-muted-foreground font-mono text-center">{caption}</caption>}
                <thead>
                    <tr className="border-b border-border bg-muted">
                        {headers.map((header, i) => (
                            <th key={i} className="px-4 py-3 text-left font-semibold text-sm">
                                {header}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row, rowIndex) => (
                        <tr key={rowIndex} className={rowIndex % 2 === 0 ? "bg-background" : "bg-muted/50"}>
                            {row.map((cell, cellIndex) => (
                                <td key={cellIndex} className="px-4 py-3 text-sm border-t border-border">
                                    {cell}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

interface ExternalLinkProps {
    href: string;
    children: React.ReactNode;
}

export function ExternalLink({ href, children }: ExternalLinkProps) {
    if (!hasValidMdxComponentProps("ExternalLink", { href })) return <ArticleContentFallback />;

    const isExternal = href.startsWith("http") && !href.startsWith("https://www.mcwachira.com");
    
    return (
        <a
            href={href}
            target={isExternal ? "_blank" : undefined}
            rel={isExternal ? "noopener noreferrer" : undefined}
            className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-accent-ink"
        >
            {children}
            {isExternal && (
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                >
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                    <polyline points="15 3 21 3 21 9" />
                    <line x1="10" x2="21" y1="14" y2="3" />
                </svg>
            )}
        </a>
    );
}

function textFromChildren(children: React.ReactNode): string {
    if (typeof children === "string" || typeof children === "number") return String(children);
    if (Array.isArray(children)) return children.map(textFromChildren).join("");
    if (React.isValidElement<{ children?: React.ReactNode }>(children)) return textFromChildren(children.props.children);
    return "";
}

function withoutMarkdownNode<T extends object>(props: T) {
    const clean = { ...props } as T & { node?: unknown };
    delete clean.node;
    return clean;
}

function createHeading(level: 2 | 3 | 4, seen: Map<string, number>) {
    return function ArticleHeading({ children, id, className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
        const title = textFromChildren(children);
        const generatedId = headingId(title, seen);
        const headingClass = level === 2
            ? "fluid-section font-bold"
            : level === 3
                ? "text-xl font-bold"
                : "text-lg font-bold";
        return React.createElement(`h${level}`, {
            ...withoutMarkdownNode(props),
            id: typeof id === "string" ? id : generatedId,
            className: `${headingClass} scroll-mt-24${className ? ` ${className}` : ""}`,
        }, children);
    };
}

export function createArticleHeadingComponents() {
    const seen = new Map<string, number>();
    return {
        h1: createHeading(2, seen),
        h2: createHeading(2, seen),
        h3: createHeading(3, seen),
        h4: createHeading(4, seen),
    };
}

function textFromNode(children: React.ReactNode): string {
    if (typeof children === "string" || typeof children === "number") return String(children);
    if (Array.isArray(children)) return children.map(textFromNode).join("");
    if (React.isValidElement<{ children?: React.ReactNode }>(children)) return textFromNode(children.props.children);
    return "";
}

interface HighlightedPreProps extends React.HTMLAttributes<HTMLPreElement> {
    dataRaw?: string;
    dataLanguage?: string;
    "data-raw"?: string;
    "data-language"?: string;
}

function HighlightedPre({ children, dataRaw, dataLanguage, className, style, ...props }: HighlightedPreProps) {
    const sourceValue = dataRaw ?? props["data-raw"];
    const languageValue = dataLanguage ?? props["data-language"];
    const source = typeof sourceValue === "string" ? sourceValue : textFromNode(children);
    const language = typeof languageValue === "string" ? languageValue : "text";
    return (
        <div className="article-code-frame my-6 overflow-hidden" data-code-language={language}>
            <div className="article-code-header">
                <span className="article-code-label">{language === "text" ? "Text" : language}</span>
                <CodeBlockCopyButton value={source} size="sm" variant="outline" title="Copy code" />
            </div>
            <pre className={`article-code ${className ?? ""}`} style={style} tabIndex={0}>
                {children}
            </pre>
        </div>
    );
}

export const mdxComponents = {
    Callout,
    CodeExample,
    ImageWithCaption,
    YouTubeEmbed,
    ComparisonTable,
    ExternalLink,
    // Override default elements for consistent styling
    h1: (props: React.HTMLAttributes<HTMLHeadingElement>) => <h2 {...props} className="fluid-section font-bold" />,
    h2: (props: React.HTMLAttributes<HTMLHeadingElement>) => <h2 {...props} className="text-2xl font-bold mt-8 mb-4" />,
    h3: (props: React.HTMLAttributes<HTMLHeadingElement>) => <h3 {...props} className="text-xl font-bold mt-6 mb-3" />,
    h4: (props: React.HTMLAttributes<HTMLHeadingElement>) => <h4 {...props} className="text-lg font-bold mt-4 mb-2" />,
    p: (props: React.HTMLAttributes<HTMLParagraphElement>) => <p {...withoutMarkdownNode(props)} className="mt-4 text-muted-foreground leading-relaxed" />,
    ul: (props: React.HTMLAttributes<HTMLUListElement>) => <ul {...withoutMarkdownNode(props)} className="mt-4 list-disc list-inside space-y-2 text-muted-foreground" />,
    ol: (props: React.HTMLAttributes<HTMLOListElement>) => <ol {...withoutMarkdownNode(props)} className="mt-4 list-decimal list-inside space-y-2 text-muted-foreground" />,
    li: (props: React.HTMLAttributes<HTMLLIElement>) => <li {...withoutMarkdownNode(props)} className="leading-relaxed" />,
    blockquote: (props: React.QuoteHTMLAttributes<HTMLQuoteElement>) => (
        <blockquote {...withoutMarkdownNode(props)} className="mt-4 border-l-4 border-accent pl-4 italic text-muted-foreground" />
    ),
    a: (props: React.AnchorHTMLAttributes<HTMLAnchorElement>) => {
        const href = typeof props.href === "string" ? props.href : undefined;
        const isExternal = href?.startsWith("http") && !href.startsWith("https://www.mcwachira.com");
        return (
            <a
                {...withoutMarkdownNode(props)}
                href={href}
                target={isExternal ? "_blank" : undefined}
                rel={isExternal ? "noopener noreferrer" : undefined}
                className="underline underline-offset-2 hover:text-accent-ink"
            />
        );
    },
    code: (props: React.HTMLAttributes<HTMLElement>) => <code {...withoutMarkdownNode(props)} className={props.className ? `font-mono text-sm ${props.className}` : "font-mono text-sm"} />,
    pre: (props: React.HTMLAttributes<HTMLPreElement> & { dataRaw?: string; dataLanguage?: string }) => <HighlightedPre {...props} />,
    hr: (props: React.HTMLAttributes<HTMLHRElement>) => <hr {...withoutMarkdownNode(props)} className="my-8 border-border" />,
    table: (props: React.TableHTMLAttributes<HTMLTableElement>) => (
        <div className="my-6 overflow-x-auto">
            <table {...withoutMarkdownNode(props)} className="w-full border-collapse" />
        </div>
    ),
    th: (props: React.ThHTMLAttributes<HTMLTableCellElement>) => <th {...withoutMarkdownNode(props)} className="px-4 py-3 text-left font-semibold text-sm border-b border-border bg-muted" />,
    td: (props: React.TdHTMLAttributes<HTMLTableCellElement>) => <td {...withoutMarkdownNode(props)} className="px-4 py-3 text-sm border-t border-border" />,
    img: (props: React.ImgHTMLAttributes<HTMLImageElement>) => {
        const { alt, ...rest } = withoutMarkdownNode(props);
        return (
            // Markdown images can occur inside paragraphs; keep this phrasing content.
            // eslint-disable-next-line @next/next/no-img-element
            <img {...rest} alt={alt || ""} className="my-6 w-full h-auto edge" loading="lazy" />
        );
    },
};

export type MDXComponents = typeof mdxComponents;
