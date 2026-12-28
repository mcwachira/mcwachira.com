"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { deletePost, savePost, type PostInput } from "../actions";
import { finishAdminAction, startAdminAction } from "@/lib/admin/action-feedback";

type PostForm = PostInput & { id?: string; expectedSha?: string };
type Props = { initialPost?: PostForm; publicUrl?: string };

const blankPost: PostForm = {
    title: "", slug: "", description: "", date: new Date().toISOString().slice(0, 10),
    updatedAt: "", tags: [], published: false, coverImage: "", category: "",
    readTime: "", seoTitle: "", seoDescription: "", body: "", format: "markdown",
};

function slugify(value: string) {
    return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function pendingTitleFor(form: PostForm, persistedPublished: boolean) {
    if (form.published !== persistedPublished) return form.published ? "Publishing" : "Unpublishing";
    return "Saving";
}

export default function PostEditor({ initialPost, publicUrl }: Props) {
    const router = useRouter();
    const isNew = !initialPost?.id;
    const [form, setForm] = useState<PostForm>(initialPost ?? blankPost);
    const [preview, setPreview] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [pending, startTransition] = useTransition();
    const [persistedPublished, setPersistedPublished] = useState(initialPost?.published ?? false);
    const [savedCommit, setSavedCommit] = useState<{ sha: string; url?: string; kind: "commit" | "file" } | null>(initialPost?.expectedSha ? { sha: initialPost.expectedSha, kind: "file" } : null);
    const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify(initialPost ?? blankPost));
    const hasUnsavedChanges = JSON.stringify(form) !== savedSnapshot;

    function update<K extends keyof PostForm>(key: K, value: PostForm[K]) {
        setForm(current => ({ ...current, [key]: value }));
    }

    function handleSave(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError(null);
        setMessage(null);
        const payload: PostInput = { ...form, slug: form.slug.trim() || slugify(form.title), tags: form.tags };
        const savingNew = !form.id;
        const publicationChanged = payload.published !== persistedPublished;
        const feedbackId = `post-save:${payload.slug}`;
        const pendingTitle = publicationChanged
            ? payload.published ? "Publishing article" : "Unpublishing article"
            : "Saving article";
        startAdminAction(feedbackId, pendingTitle, "Committing the article to the configured GitHub branch.");
        startTransition(async () => {
            try {
                const result = await savePost(payload);
                const savedForm = { ...payload, id: result.id, expectedSha: result.sha };
                setForm(savedForm);
                setSavedSnapshot(JSON.stringify(savedForm));
                setPersistedPublished(payload.published);
                setSavedCommit(result.commitSha ? { sha: result.commitSha, url: result.commitUrl, kind: "commit" } : { sha: result.sha, kind: "file" });
                const action = publicationChanged
                    ? payload.published ? "published" : "unpublished"
                    : savingNew && !payload.published ? "draft saved" : "updated";
                const title = action === "published" ? "Article published successfully"
                    : action === "unpublished" ? "Article unpublished"
                        : action === "draft saved" ? "Draft saved to GitHub"
                            : "Article updated on GitHub";
                const description = result.commitSha
                    ? `GitHub commit ${result.commitSha.slice(0, 7)} was accepted.${result.cacheInvalidated ? " Public cache invalidation was requested; availability has not been verified." : " Public cache invalidation failed; the GitHub commit is saved."}`
                    : `GitHub saved revision ${result.sha.slice(0, 7)}.${result.cacheInvalidated ? " Public cache invalidation was requested; availability has not been verified." : " Public cache invalidation failed; the GitHub write is saved."}`;
                const indexNowWarning = result.indexNow.reason === "upstream-failure" || result.indexNow.reason === "invalid-key";
                const indexNowNote = result.indexNow.submitted
                    ? result.indexNow.validationPending ? " IndexNow received the URL request; key validation is pending." : " IndexNow accepted the URL update; this does not confirm search indexing."
                    : indexNowWarning ? " The GitHub write succeeded, but IndexNow did not accept the URL update." : "";
                finishAdminAction(feedbackId, {
                    title: result.cacheInvalidated ? title : "Saved to GitHub; cache refresh failed",
                    description: `${description}${indexNowNote}`,
                    type: result.cacheInvalidated && !indexNowWarning ? "success" : "warning",
                });
                setMessage(result.cacheInvalidated
                    ? `Saved to GitHub at revision ${result.sha.slice(0, 7)}.`
                    : "GitHub saved the article, but the public cache could not be refreshed. Refresh the public page after checking the repository.");
                if (isNew || result.id !== form.id) router.replace(`/admin/posts/${result.id}`);
                router.refresh();
            } catch (cause) {
                const description = cause instanceof Error ? cause.message : "Could not save the GitHub article.";
                setError(description);
                finishAdminAction(feedbackId, { title: "Article was not saved", description, type: "error" });
            }
        });
    }

    function handleDelete() {
        if (!form.id || !form.expectedSha) return;
        if (!window.confirm(`Delete “${form.title}” from the configured GitHub branch? This cannot be undone.`)) return;
        setError(null);
        setMessage(null);
        const feedbackId = `post-delete:${form.id}`;
        startAdminAction(feedbackId, "Deleting article", "Removing the article from the configured GitHub branch.");
        startTransition(async () => {
            try {
                const result = await deletePost({ id: form.id!, expectedSha: form.expectedSha! });
                const indexNowWarning = result.indexNow.reason === "upstream-failure" || result.indexNow.reason === "invalid-key";
                finishAdminAction(feedbackId, {
                    title: result.cacheInvalidated ? "Article deleted from GitHub" : "Article deleted; cache refresh failed",
                    description: `${result.cacheInvalidated ? "The GitHub deletion was accepted." : "GitHub accepted the deletion, but public cache invalidation failed."}${result.indexNow.submitted ? result.indexNow.validationPending ? " IndexNow received the URL request; key validation is pending." : " IndexNow accepted the URL update; this does not confirm search indexing." : indexNowWarning ? " IndexNow did not accept the URL update." : ""}`,
                    type: result.cacheInvalidated && !indexNowWarning ? "success" : "warning",
                });
                router.push("/admin/posts");
                router.refresh();
            } catch (cause) {
                const description = cause instanceof Error ? cause.message : "Could not delete the GitHub article.";
                setError(description);
                finishAdminAction(feedbackId, { title: "Article was not deleted", description, type: "error" });
            }
        });
    }

    const fieldClass = "w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

    return (
        <form onSubmit={handleSave} className="max-w-5xl space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <Link href="/admin/posts" className="text-sm text-muted-foreground underline underline-offset-4">← Writing</Link>
                    <h1 className="mt-3 text-2xl font-semibold tracking-tight">{isNew ? "New GitHub article" : form.title || "Edit article"}</h1>
                    <p className="mt-1 text-sm text-muted-foreground">Source of truth: configured GitHub repository and branch. Saves create a GitHub commit; publication is controlled by the frontmatter `published` value.</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    {!isNew && publicUrl && form.published && <Link href={publicUrl} target="_blank" rel="noopener noreferrer" className="text-sm underline underline-offset-4">View on site ↗</Link>}
                    <button type="submit" disabled={pending} className="rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-50">{pending ? `${pendingTitleFor(form, persistedPublished)}…` : "Save to GitHub"}</button>
                </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span className="capitalize">GitHub status: {persistedPublished ? "Published" : "Draft"}</span>
                {savedCommit && <span>GitHub {savedCommit.kind === "commit" ? "commit" : "file revision"}: {savedCommit.url ? <a href={savedCommit.url} target="_blank" rel="noreferrer" className="underline underline-offset-4">{savedCommit.sha.slice(0, 7)}</a> : savedCommit.sha.slice(0, 7)}</span>}
                {hasUnsavedChanges && <span role="status" className="text-foreground">Unsaved changes</span>}
            </div>
            {error && <div role="alert" className="border border-destructive/40 p-3 text-sm text-destructive">{error}</div>}
            {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
            <section className="grid gap-4 border-t pt-6 md:grid-cols-2">
                <label className="space-y-2 text-sm font-medium md:col-span-2">Title<input required value={form.title} onChange={event => update("title", event.target.value)} className={fieldClass} /></label>
                <label className="space-y-2 text-sm font-medium">Slug<input required pattern="[a-z0-9]+(-[a-z0-9]+)*" value={form.slug} placeholder={slugify(form.title) || "article-slug"} onChange={event => update("slug", event.target.value)} className={fieldClass} /><span className="block text-xs text-muted-foreground">Lowercase letters, numbers and hyphens.</span></label>
                <label className="space-y-2 text-sm font-medium">Format<select disabled={!isNew} value={form.format} onChange={event => update("format", event.target.value as PostInput["format"])} className={`${fieldClass} disabled:cursor-not-allowed disabled:opacity-60`}><option value="markdown">Markdown (.md)</option><option value="mdx">Restricted MDX (.mdx)</option></select>{!isNew && <span className="block text-xs text-muted-foreground">Existing article file format is preserved.</span>}</label>
                <label className="space-y-2 text-sm font-medium">Publication status<select value={form.published ? "published" : "draft"} onChange={event => update("published", event.target.value === "published")} className={fieldClass}><option value="draft">Draft</option><option value="published">Published</option></select></label>
                <label className="space-y-2 text-sm font-medium">Publication date<input type="date" required value={form.date.slice(0, 10)} onChange={event => update("date", event.target.value)} className={fieldClass} /></label>
                <label className="space-y-2 text-sm font-medium">Updated date<input type="date" value={form.updatedAt.slice(0, 10)} onChange={event => update("updatedAt", event.target.value)} className={fieldClass} /></label>
                <label className="space-y-2 text-sm font-medium">Category<input value={form.category} onChange={event => update("category", event.target.value)} className={fieldClass} /></label>
                <label className="space-y-2 text-sm font-medium">Tags, comma separated<input value={form.tags.join(", ")} onChange={event => update("tags", event.target.value.split(",").map(tag => tag.trim()).filter(Boolean))} className={fieldClass} /></label>
                <label className="space-y-2 text-sm font-medium md:col-span-2">Description<textarea required rows={3} value={form.description} onChange={event => update("description", event.target.value)} className={fieldClass} /></label>
                <label className="space-y-2 text-sm font-medium md:col-span-2">Cover image URL or same-origin path<input value={form.coverImage} onChange={event => update("coverImage", event.target.value)} className={fieldClass} /></label>
                <label className="space-y-2 text-sm font-medium">Reading time<input value={form.readTime} placeholder="Calculated when blank" onChange={event => update("readTime", event.target.value)} className={fieldClass} /></label>
            </section>
            <section className="space-y-4 border-t pt-6">
                <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Article content</h2><p className="mt-1 text-xs text-muted-foreground">Markdown is supported. MDX remains subject to the public site&apos;s restricted renderer.</p></div><button type="button" onClick={() => setPreview(value => !value)} className="text-sm underline underline-offset-4">{preview ? "Edit source" : "Preview Markdown"}</button></div>
                {preview ? <div className="prose-cw min-h-64 rounded-lg border p-5"><ReactMarkdown remarkPlugins={[remarkGfm]}>{form.body || "_Nothing written yet._"}</ReactMarkdown></div> : <textarea aria-label="Article Markdown or restricted MDX source" rows={24} value={form.body} onChange={event => update("body", event.target.value)} className={`${fieldClass} resize-y font-mono leading-6`} />}
            </section>
            <section className="grid gap-4 border-t pt-6 md:grid-cols-2">
                <label className="space-y-2 text-sm font-medium">Search title<input value={form.seoTitle} onChange={event => update("seoTitle", event.target.value)} className={fieldClass} /></label>
                <label className="space-y-2 text-sm font-medium">Search description<textarea rows={2} value={form.seoDescription} onChange={event => update("seoDescription", event.target.value)} className={fieldClass} /></label>
            </section>
            {!isNew && <section className="border-t pt-6"><button type="button" disabled={pending} onClick={handleDelete} className="text-sm text-destructive underline underline-offset-4 disabled:opacity-50">Delete article from GitHub</button></section>}
        </form>
    );
}
