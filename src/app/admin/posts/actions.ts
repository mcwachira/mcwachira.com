"use server";

import { revalidatePath, updateTag } from "next/cache";
import { deleteWritingPost, saveWritingPost, type WritingPostInput } from "@/lib/writing/admin";

export type PostInput = WritingPostInput & { id?: string; expectedSha?: string };

function revalidateWriting(previousSlug?: string, nextSlug?: string) {
    const refresh = [
        () => updateTag("writing-articles"),
        () => revalidatePath("/"),
        () => revalidatePath("/writing"),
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
    return { id: result.slug, previousId: result.previousSlug, sha: result.sha, ...(result.commitSha ? { commitSha: result.commitSha } : {}), ...(result.commitUrl ? { commitUrl: result.commitUrl } : {}), cacheInvalidated };
}

export async function deletePost(input: { id: string; expectedSha: string }) {
    const result = await deleteWritingPost({ slug: input.id, expectedSha: input.expectedSha });
    const cacheInvalidated = revalidateWriting(result.slug);
    return { ok: true as const, cacheInvalidated };
}
