"use server";

import { revalidatePath, updateTag } from "next/cache";
import { deleteWritingPost, saveWritingPost, type WritingPostInput } from "@/lib/writing/admin";
import { notifyIndexNow, type IndexNowResult } from "@/lib/seo/indexnow";

export type PostInput = WritingPostInput & { id?: string; expectedSha?: string };

function revalidateWriting(previousSlug?: string, nextSlug?: string) {
    const refresh = [
        () => updateTag("writing-articles"),
        () => revalidatePath("/"),
        () => revalidatePath("/writing"),
        () => revalidatePath("/sitemap.xml"),
        () => revalidatePath("/admin/posts"),
        ...(previousSlug ? [() => revalidatePath(`/writing/${previousSlug}`)] : []),
        ...(nextSlug ? [() => revalidatePath(`/writing/${nextSlug}`)] : []),
    ];
    let ok = true;
    for (const invalidate of refresh) {
        try { invalidate(); } catch { ok = false; }
    }
    return ok;
}

export async function savePost(input: PostInput) {
    const result = await saveWritingPost(input);
    const cacheInvalidated = revalidateWriting(result.previousSlug, result.slug);
    const urls = [
        ...(result.wasPublished && result.previousSlug && (!input.published || result.previousSlug !== result.slug) ? [`/writing/${result.previousSlug}`] : []),
        ...(input.published ? [`/writing/${result.slug}`] : []),
    ];
    const indexNow: IndexNowResult = urls.length && result.changed
        ? cacheInvalidated ? await notifyIndexNow(urls) : { submitted: false, reason: "cache-not-invalidated" }
        : { submitted: false, reason: "disabled" };
    return { id: result.slug, previousId: result.previousSlug, sha: result.sha, ...(result.commitSha ? { commitSha: result.commitSha } : {}), ...(result.commitUrl ? { commitUrl: result.commitUrl } : {}), cacheInvalidated, indexNow };
}

export async function deletePost(input: { id: string; expectedSha: string }) {
    const result = await deleteWritingPost({ slug: input.id, expectedSha: input.expectedSha });
    const cacheInvalidated = revalidateWriting(result.slug);
    const indexNow: IndexNowResult = result.wasPublished
        ? cacheInvalidated ? await notifyIndexNow([`/writing/${result.slug}`]) : { submitted: false, reason: "cache-not-invalidated" }
        : { submitted: false, reason: "disabled" };
    return { ok: true as const, cacheInvalidated, indexNow };
}
