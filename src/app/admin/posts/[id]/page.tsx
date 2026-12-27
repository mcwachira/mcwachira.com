
import { notFound } from "next/navigation";
import { getAdminClient } from "@/integrations/supabase/admin";
import PostEditor from "./post-editor";
import type { PostStatus } from "../actions";
import { getArticleBySlug, GitHubContentError } from "@/lib/writing";

const validStatuses: PostStatus[] = [
    "draft",
    "published",
    "scheduled",
    "needs-review",
    "archived",
];

function normalizeStatus(value: string | null): PostStatus {
    return validStatuses.includes(value as PostStatus)
        ? (value as PostStatus)
        : "draft";
}
export default async function AdminPostEditorPage({
                                                      params,
                                                  }: {
    params: Promise<{ id: string }>;
}) {
    const { id } = await params;
    const supabase = await getAdminClient(true);

    if (id === "new") {
        return <PostEditor />;
    }

    const { data: post, error } = await supabase
        .from("posts")
        .select("*")
        .eq("slug", id)
        .maybeSingle();

    if (error) {
        throw new Error(`Could not load post: ${error.message}`);
    }

    if (!post) {
        notFound();
    }
    let publicUrl: string | undefined;
    try {
        const article = await getArticleBySlug(post.slug);
        if (article) publicUrl = `/writing/${article.frontmatter.slug}`;
    } catch (error) {
        if (!(error instanceof GitHubContentError)) throw error;
        console.error("Could not check the public article:", error.code);
    }

    return (
        <PostEditor
            publicUrl={publicUrl}
            initialPost={{
                id: post.slug,
                title: post.title ?? "",
                slug: post.slug ?? "",
                excerpt: post.excerpt ?? "",
                body: post.body ?? "",
                category: post.category ?? "",
                tags: post.tags ?? [],
                published_at: post.published_at ?? "",
                read_time: post.read_time ?? "",
                status: normalizeStatus(post.status),
                featured: post.featured ?? false,
                seo_title: post.seo_title ?? "",
                seo_description: post.seo_description ?? "",
            }}
        />
    );
}
