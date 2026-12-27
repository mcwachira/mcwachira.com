"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { deletePost, savePost, type PostInput } from "../actions";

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

export default function PostEditor({ initialPost, publicUrl }: Props) {
    const router = useRouter();
    const isNew = !initialPost?.id;
    const [form, setForm] = useState<PostForm>(initialPost ?? blankPost);
    const [preview, setPreview] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [pending, startTransition] = useTransition();

    function update<K extends keyof PostForm>(key: K, value: PostForm[K]) {
        setForm(current => ({ ...current, [key]: value }));
    }

    function handleSave(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError(null);
        setMessage(null);
        const payload: PostInput = { ...form, slug: form.slug.trim() || slugify(form.title), tags: form.tags };
        startTransition(async () => {
            try {
                const result = await savePost(payload);
                setForm(current => ({ ...current, id: result.id, expectedSha: result.sha }));
                setMessage("Article committed to the configured GitHub branch.");
                if (isNew || result.id !== form.id) router.replace(`/admin/posts/${result.id}`);
                router.refresh();
            } catch (cause) {
                setError(cause instanceof Error ? cause.message : "Could not save the GitHub article.");
            }
        });
    }

    function handleDelete() {
        if (!form.id || !form.expectedSha) return;
        if (!window.confirm(`Delete “${form.title}” from the configured GitHub branch? This cannot be undone.`)) return;
        setError(null);
        setMessage(null);
        startTransition(async () => {
            try {
                await deletePost({ id: form.id!, expectedSha: form.expectedSha! });
                router.push("/admin/posts");
                router.refresh();
            } catch (cause) {
                setError(cause instanceof Error ? cause.message : "Could not delete the GitHub article.");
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
                    <button type="submit" disabled={pending} className="rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-50">{pending ? "Committing…" : "Save to GitHub"}</button>
                </div>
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
