import Link from "next/link";
import PostsClient from "./posts-client";
import { listWritingPosts } from "@/lib/writing/admin";
import { getAdminClient } from "@/integrations/supabase/admin";

export default async function AdminPostsPage() {
    await getAdminClient(true);
    const result = await listWritingPosts().then(
        posts => ({ posts, error: null as string | null }),
        error => ({ posts: null, error: error instanceof Error ? error.message : "Could not load GitHub articles." }),
    );
    if (result.error) {
        return (
            <section role="alert" className="max-w-3xl space-y-3 border border-destructive/40 p-5">
                <h1 className="text-xl font-semibold">GitHub writing is unavailable</h1>
                <p className="text-sm text-muted-foreground">{result.error}</p>
                <p className="text-sm text-muted-foreground">
                    Configure the writing repository owner, name and branch. Editing also requires a server-only GitHub token with Contents write access. No Supabase post records are used by this screen.
                </p>
            </section>
        );
    }
    const posts = result.posts ?? [];
    return (
        <div className="space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight">Writing</h1>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Articles are read and published from the configured GitHub repository and branch.
                        </p>
                    </div>
                    <Link href="/admin/posts/new" className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
                        New article
                    </Link>
                </div>
                <PostsClient posts={posts.map(post => ({
                    id: post.slug,
                    title: post.frontmatter.title,
                    slug: post.slug,
                    category: post.frontmatter.category ?? "",
                    published: post.frontmatter.published,
                    date: post.frontmatter.date,
                    body: post.body,
                    sha: post.sha,
                }))} />
        </div>
    );
}
