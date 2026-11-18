import "server-only";
import type { getAdminClient } from "@/integrations/supabase/admin";

export async function postMetadataPayload(client: Awaited<ReturnType<typeof getAdminClient>>, tags: string[], featured: boolean): Promise<{ tags?: string[]; featured?: boolean }> {
    const { error } = await client.from("posts").select("tags,featured").limit(0);
    if (!error) return { tags, featured };
    if (error.code !== "42703" && error.code !== "PGRST204") throw new Error("Could not verify post metadata support.");
    if (tags.length || featured) throw new Error("Post tags and featured status require the pending database migration. Your changes have not been saved.");
    return {};
}
