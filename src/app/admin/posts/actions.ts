"use server";

import { revalidatePath, updateTag } from "next/cache";
import { deleteWritingPost, saveWritingPost, type WritingPostInput } from "@/lib/writing/admin";

export type PostInput = WritingPostInput & { id?: string; expectedSha?: string };

function revalidateWriting(previousSlug?: string, nextSlug?: string) {
    updateTag("writing-articles");
    revalidatePath("/");
    revalidatePath("/writing");
    revalidatePath("/admin/posts");
    if (previousSlug) revalidatePath(`/writing/${previousSlug}`);
    if (nextSlug) revalidatePath(`/writing/${nextSlug}`);
}

export async function savePost(input: PostInput) {
    const result = await saveWritingPost(input);
    revalidateWriting(result.previousSlug, result.slug);
    return { id: result.slug, previousId: result.previousSlug, sha: result.sha };
}

export async function deletePost(input: { id: string; expectedSha: string }) {
    const result = await deleteWritingPost({ slug: input.id, expectedSha: input.expectedSha });
    revalidateWriting(result.slug);
    return { ok: true as const };
}
