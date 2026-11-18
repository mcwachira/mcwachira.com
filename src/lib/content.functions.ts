import "server-only";

import { createClient } from "@supabase/supabase-js";
import { cacheLife, cacheTag } from "next/cache";
import type { Database } from "@/integrations/supabase/types";
import { experience, skills } from "@/data/site";

const fallbackExperiences = experience.map(({ start, end, ...item }, index) => ({
    ...item, id: `profile-${index}`, start_label: start, end_label: end, sort_order: index,
}));
const fallbackSkills = skills.flatMap(group => group.items.map((item, index) => ({
    ...item, id: `${group.group}-${index}`, category: group.group, sort_order: index,
})));

function publicClient() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return null;
    return createClient<Database>(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: {
            fetch: (input, init) => {
                const headers = new Headers(init?.headers);
                if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
                headers.set("apikey", key);
                return fetch(input, { ...init, headers, signal: init?.signal ?? AbortSignal.timeout(15000) });
            },
        },
    });
}

export async function listProjects() {
    "use cache";
    cacheLife("hours");
    cacheTag("public-projects");
    const client = publicClient();
    if (!client) return [];
    const { data, error } = await client.from("projects")
        .select("slug, kind, title, data, featured, featured_order, current_build, sort_order, updated_at")
        .eq("state", "published").order("sort_order");
    if (error) throw new Error(`Projects query failed: ${error.message}`);
    return data;
}

export async function listPosts() {
    "use cache";
    cacheLife("hours");
    cacheTag("public-posts");
    const client = publicClient();
    if (!client) return [];
    const { data, error } = await client.from("posts")
        .select("slug, title, excerpt, category, published_at, read_time, body")
        .eq("status", "published").order("published_at", { ascending: false });
    if (error) throw new Error(`Posts query failed: ${error.message}`);
    return data.map(({ body, ...post }) => ({ ...post, hasBody: Boolean(body?.trim()) }));
}

export async function getPost(slug: string) {
    "use cache";
    cacheLife("hours");
    cacheTag("public-posts", `public-post-${slug}`);
    const client = publicClient();
    if (!client) return null;
    const { data, error } = await client.from("posts")
        .select("slug, title, excerpt, category, published_at, updated_at, read_time, body, seo_title, seo_description")
        .eq("status", "published").eq("slug", slug).maybeSingle();
    if (error) throw new Error(`Post query failed: ${error.message}`);
    return data;
}

export async function listExperiences() {
    "use cache";
    cacheLife("hours");
    cacheTag("public-experiences");
    const client = publicClient();
    if (!client) return fallbackExperiences;
    const { data, error } = await client.from("experiences")
        .select("id, role, company, location, start_label, end_label, kind, description, achievements, sort_order").eq("is_published", true).order("sort_order");
    if (error) {
        console.error("Experiences query failed:", error.message);
        return [];
    }
    return data;
}

export async function listSkills() {
    "use cache";
    cacheLife("hours");
    cacheTag("public-skills");
    const client = publicClient();
    if (!client) return fallbackSkills;
    const { data, error } = await client.from("skills")
        .select("id, name, category, level, evidence, sort_order").eq("is_published", true).order("sort_order");
    if (error) {
        console.error("Skills query failed:", error.message);
        return [];
    }
    return data;
}

export async function getSettings() {
    "use cache";
    cacheLife("hours");
    cacheTag("public-site-settings");
    const client = publicClient();
    if (!client) return null;
    const { data, error } = await client.from("site_settings").select("data").eq("key", "site").maybeSingle();
    if (error) {
        console.error("Site settings query failed:", error.message);
        return null;
    }
    return data?.data ?? null;
}
