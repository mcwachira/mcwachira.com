import { notFound } from "next/navigation";
import PostEditor from "./post-editor";
import { getWritingPost } from "@/lib/writing/admin";
import { getAdminClient } from "@/integrations/supabase/admin";

export default async function AdminWritingEditorPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    await getAdminClient(true);
    if (id === "new") return <PostEditor />;
    let post;
    try {
        post = await getWritingPost(id);
    } catch (error) {
        return <section role="alert" className="max-w-3xl space-y-3 border border-destructive/40 p-5">
            <h1 className="text-xl font-semibold">GitHub article is unavailable</h1>
            <p className="text-sm text-muted-foreground">{error instanceof Error ? error.message : "Could not load the GitHub article."}</p>
        </section>;
    }
    if (!post) notFound();
    return <PostEditor
        publicUrl={post.frontmatter.published ? `/writing/${post.slug}` : undefined}
        initialPost={{
            id: post.slug,
            expectedSha: post.sha,
            title: post.frontmatter.title,
            slug: post.frontmatter.slug,
            description: post.frontmatter.description,
            date: post.frontmatter.date,
            updatedAt: post.frontmatter.updatedAt ?? "",
            tags: post.frontmatter.tags,
            published: post.frontmatter.published,
            coverImage: post.frontmatter.coverImage ?? "",
            category: post.frontmatter.category ?? "",
            readTime: post.frontmatter.readTime ?? "",
            seoTitle: post.frontmatter.seoTitle ?? "",
            seoDescription: post.frontmatter.seoDescription ?? "",
            body: post.body,
            format: post.format,
        }}
    />;
}
