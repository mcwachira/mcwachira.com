
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Page } from "@/components/page-layout";
import { StructuredData } from "@/components/structured-data";
import { ArticleRenderer, ArticleTableOfContents } from "@/components/writing";
import { extractArticleHeadings } from "@/lib/writing/article-headings";
import { getArticleBySlug, getAllArticles, getPublishedArticleSlugs, GitHubContentError } from "@/lib/writing";
import { articleEntity, breadcrumbEntity, entityGraph, genuineModifiedDate, webPageEntity, SITE_ORIGIN } from "@/lib/seo/structured-data";

const VALIDATION_SLUG = "__next_cache_validation__";

// Resolve publication status before streaming to preserve HTTP 404 responses.
export const instant = false;

export async function generateStaticParams() {
    let slugs: string[] = [];
    try {
        slugs = await getPublishedArticleSlugs();
    } catch (error) {
        if (!(error instanceof GitHubContentError)) throw error;
        console.error("Writing prerender source is unavailable:", error.code);
    }

    return slugs.length > 0
        ? slugs.map((slug) => ({ slug }))
        : [{ slug: VALIDATION_SLUG }];
}

async function getPost(slug: string) {
    const article = await getArticleBySlug(slug);

    if (!article || !article.frontmatter.published) {
        return null;
    }

    return {
        slug: article.frontmatter.slug,
        title: article.frontmatter.title,
        excerpt: article.frontmatter.description,
        category: article.frontmatter.category ?? "General",
        publishedAt: article.frontmatter.date,
        updatedAt: article.frontmatter.updatedAt,
        readTime: article.readingTime,
        body: article.content,
        format: article.format,
        seoTitle: article.frontmatter.seoTitle,
        seoDescription: article.frontmatter.seoDescription,
        tags: article.frontmatter.tags,
        coverImage: article.frontmatter.coverImage,
    };
}

async function getPosts() {
    return getAllArticles();
}

type PageProps = {
    params: Promise<{ slug: string }>;
};

export async function generateMetadata({
                                            params,
                                        }: PageProps): Promise<Metadata> {
    const { slug } = await params;
    const post = await getPost(slug);

    if (!post) {
        notFound();
    }

    const title = post.seoTitle?.trim() || post.title;
    const description = post.seoDescription?.trim() || post.excerpt;
    const url = `https://www.mcwachira.com/writing/${post.slug}`;

    return {
        title,
        description,
        authors: [{ name: "Charles Wachira", url: "https://www.mcwachira.com/about" }],
        alternates: {
            canonical: url,
        },
        openGraph: {
            title,
            description,
            type: "article",
            url,
            publishedTime: post.publishedAt,
            modifiedTime: post.updatedAt,
            authors: ["Charles Wachira"],
            tags: post.tags,
            ...(post.coverImage ? { images: [post.coverImage] } : {}),
        },
        twitter: {
            card: "summary_large_image",
            title,
            description,
            ...(post.coverImage ? { images: [post.coverImage] } : {}),
        },
    };
}

function formatDate(date: string) {
    const parsed = new Date(date);

    if (Number.isNaN(parsed.getTime())) {
        return date;
    }

    return new Intl.DateTimeFormat("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
    }).format(parsed);
}

export default async function BlogPostPage({ params }: PageProps) {
    const { slug } = await params;

    const [post, allPosts] = await Promise.all([
        getPost(slug),
        getPosts(),
    ]);

    if (!post || !post.body) {
        notFound();
    }

    const others = allPosts
        .filter((item) => item.slug !== slug && item.published)
        .slice(0, 2);
    const headings = extractArticleHeadings(post.body);
    const showContents = headings.length >= 4;

    const url = `${SITE_ORIGIN}/writing/${post.slug}`;
    const structuredData = entityGraph(
        webPageEntity(url, post.title, { "@id": `${url}#article` }),
        articleEntity({
            url,
            title: post.seoTitle?.trim() || post.title,
            description: post.seoDescription?.trim() || post.excerpt,
            datePublished: post.publishedAt,
            dateModified: genuineModifiedDate(post.updatedAt, post.publishedAt),
            image: post.coverImage,
            tags: post.tags,
        }),
        breadcrumbEntity(url, [
            { name: "Home", url: `${SITE_ORIGIN}/` },
            { name: "Writing", url: `${SITE_ORIGIN}/writing` },
            { name: post.title, url },
        ]),
    );

    const shares = [
        {
            label: "Share on X",
            href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(post.title)}&url=${encodeURIComponent(url)}`,
        },
        {
            label: "Share on LinkedIn",
            href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`,
        },
        {
            label: "Share by email",
            href: `mailto:?subject=${encodeURIComponent(post.title)}&body=${encodeURIComponent(url)}`,
        },
    ];

    return (
        <Page>
            <StructuredData data={structuredData} />
            <article className="shell grid12 py-10 md:py-14 lg:py-16">
                <div className="col-span-2 md:col-span-6 lg:col-span-10 lg:col-start-2">
                    <div className="grid min-w-0 grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_14rem] lg:gap-x-12">
                        <header className="min-w-0 max-w-[52rem]">
                            <Link
                                href="/writing"
                                className="label border-b border-accent pb-0.5 text-foreground"
                            >
                                ← All notes
                            </Link>

                            <h1 className="fluid-section mt-3 font-bold">
                                {post.title}
                            </h1>

                            <p className="mt-4 flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                                <span>{post.category}</span>
                                <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
                                <span>{post.readTime}</span>
                            </p>

                            {post.excerpt && (
                                <p className="mt-4 max-w-[70ch] text-lg leading-relaxed text-muted-foreground">
                                    {post.excerpt}
                                </p>
                            )}
                            <p className="label mt-5 normal-case tracking-normal text-muted-foreground">
                                By Charles Wachira
                                {post.updatedAt && post.updatedAt !== post.publishedAt && (
                                    <> · Updated <time dateTime={post.updatedAt}>{formatDate(post.updatedAt)}</time></>
                                )}
                            </p>
                        </header>

                        {showContents && (
                            <aside className="min-w-0 lg:row-span-2 lg:self-start lg:sticky lg:top-24 lg:pt-1" aria-label="Article navigation">
                                <ArticleTableOfContents headings={headings} />
                            </aside>
                        )}

                        <div className="prose-cw min-w-0 max-w-[52rem] border-t border-border pt-7 md:pt-8">
                            <ArticleRenderer content={post.body} format={post.format} />
                        </div>
                    </div>
                </div>

                <footer className="col-span-2 mt-12 border-t border-border pt-8 md:col-span-6 lg:col-span-10 lg:col-start-2">
                    <p className="label">Share this note</p>

                    <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
                        {shares.map((share) => (
                            <li key={share.label}>
                                <a
                                    href={share.href}
                                    target={
                                        share.href.startsWith("mailto:")
                                            ? undefined
                                            : "_blank"
                                    }
                                    rel="noreferrer"
                                    className="font-mono text-xs underline underline-offset-4 hover:text-accent-ink"
                                >
                                    {share.label}
                                </a>
                            </li>
                        ))}
                    </ul>

                    {others.length > 0 && (
                        <>
                            <p className="label mt-10">More notes</p>

                            <ul className="mt-3 divide-y divide-rule border-y border-rule">
                                {others.map((item) => (
                                    <li
                                        key={item.slug}
                                        className="flex flex-wrap items-baseline justify-between gap-3 py-4"
                                    >
                                        <Link
                                            href={`/writing/${item.slug}`}
                                            className="font-display text-lg font-bold hover:underline"
                                        >
                                            {item.title}
                                        </Link>

                                        <span className="label">
                                            {formatDate(item.date)}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}
                </footer>
            </article>
        </Page>
    );
}
