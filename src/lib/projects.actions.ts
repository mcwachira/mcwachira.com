"use server";

import { revalidatePath, updateTag } from "next/cache";
import { getAdminClient } from "@/integrations/supabase/admin";
import type { Database, Json } from "@/integrations/supabase/types";
import { caseStudyDataSchema, engineeringDataSchema, getProjectVerification } from "./project-data";
import { notifyIndexNow, type IndexNowResult } from "@/lib/seo/indexnow";

const PROJECT_MEDIA_BUCKET = "project-media";
const PROJECT_MEDIA_MAX_BYTES = 5 * 1024 * 1024;
const PROJECT_MEDIA_TYPES = new Map([
    ["image/jpeg", { extension: "jpg", signature: (bytes: Uint8Array) => bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff && bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9 }],
    ["image/png", { extension: "png", signature: (bytes: Uint8Array) => bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && String.fromCharCode(...bytes.slice(12, 16)) === "IHDR" }],
    ["image/webp", { extension: "webp", signature: (bytes: Uint8Array) => String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP" }],
]);

function mediaObjectPath(url: string) {
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!base) throw new Error("Supabase Storage is not configured.");
    let parsed: URL;
    try { parsed = new URL(url); } catch { throw new Error("Invalid project media URL."); }
    if (parsed.protocol !== "https:" || parsed.hostname !== new URL(base).hostname) throw new Error("Project media must belong to this Supabase project.");
    const prefix = "/storage/v1/object/public/project-media/";
    if (!parsed.pathname.startsWith(prefix)) throw new Error("Only project-media bucket objects can be managed here.");
    const path = decodeURIComponent(parsed.pathname.slice(prefix.length));
    if (!/^projects\/[a-z0-9]+(?:-[a-z0-9]+)*\/[a-f0-9-]+\.(?:jpg|png|webp)$/i.test(path)) throw new Error("Invalid project media object path.");
    return path;
}

function containsMedia(value: unknown, target: string): boolean {
    if (value === target) return true;
    if (Array.isArray(value)) return value.some(item => containsMedia(item, target));
    if (value && typeof value === "object") return Object.values(value).some(item => containsMedia(item, target));
    return false;
}

export async function uploadProjectMedia(projectSlug: string, file: File) {
    const supabase = await getAdminClient();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(projectSlug) || projectSlug.length > 180) throw new Error("A valid project slug is required for the upload path.");
    if (!(file instanceof File)) throw new Error("Choose an image file to upload.");
    if (file.size <= 0 || file.size > PROJECT_MEDIA_MAX_BYTES) throw new Error("Project images must be between 1 byte and 5 MB.");
    const imageType = PROJECT_MEDIA_TYPES.get(file.type);
    if (!imageType) throw new Error("Upload a JPEG, PNG or WebP image.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!imageType.signature(bytes)) throw new Error("The file contents do not match the selected image type.");
    const objectPath = `projects/${projectSlug}/${crypto.randomUUID()}.${imageType.extension}`;
    const { error } = await supabase.storage.from(PROJECT_MEDIA_BUCKET).upload(objectPath, bytes, {
        contentType: file.type,
        cacheControl: "31536000",
        upsert: false,
    });
    if (error) throw new Error(`Project image upload failed: ${error.message}`);
    const { data } = supabase.storage.from(PROJECT_MEDIA_BUCKET).getPublicUrl(objectPath);
    return { url: data.publicUrl, path: objectPath };
}

export async function deleteProjectMedia(url: string) {
    const supabase = await getAdminClient();
    const objectPath = mediaObjectPath(url);
    const { data: projects, error: queryError } = await supabase.from("projects").select("slug,data");
    if (queryError) throw new Error("Could not verify project image references. The image was not deleted.");
    if ((projects ?? []).some(project => containsMedia(project.data, url))) {
        throw new Error("This image is still used by a project. Replace or remove every reference before deleting it.");
    }
    const { error } = await supabase.storage.from(PROJECT_MEDIA_BUCKET).remove([objectPath]);
    if (error) throw new Error(`Project image deletion failed: ${error.message}`);
    return { ok: true as const };
}

type ProjectInsert =
    Database["public"]["Tables"]["projects"]["Insert"];

type ProjectUpdate =
    Database["public"]["Tables"]["projects"]["Update"];

export type ProjectInput = {
    slug: string;
    title: string;
    kind: string;
    state: string;
    verification: string;
    featured: boolean;
    featured_order: number;
    current_build: boolean;
    sort_order: number;
    data: Json;
};

function stableJson(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
    if (value && typeof value === "object") {
        return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
    }
    return JSON.stringify(value) ?? "undefined";
}

function projectChanged(previous: Record<string, unknown>, next: ProjectInsert): boolean {
    const fields = ["slug", "title", "kind", "state", "featured", "featured_order", "current_build", "sort_order", "data"] as const;
    return fields.some((field) => stableJson(previous[field]) !== stableJson(next[field]));
}

function revalidateProject(slugs: string[]) {
    const paths = ["/admin", "/admin/projects", "/", "/work", "/sitemap.xml", ...slugs.flatMap((slug) => [`/admin/projects/${slug}`, `/work/${slug}`])];
    let ok = true;
    try { updateTag("public-projects"); } catch { ok = false; }
    for (const path of paths) {
        try { revalidatePath(path); } catch { ok = false; }
    }
    return ok;
}


function validateProject(input: ProjectInput) {
    if (!input || typeof input !== "object") {
        throw new Error("Invalid project data.");
    }

    const title = typeof input.title === "string" ? input.title.trim() : "";
    const slug = typeof input.slug === "string" ? input.slug.trim() : "";

    if (!title) {
        throw new Error("Project title is required.");
    }

    if (!slug) {
        throw new Error("Project slug is required.");
    }

    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 180) {
        throw new Error(
            "Project slug must use lowercase letters, numbers and hyphens.",
        );
    }

    if (!["engineering", "case-study"].includes(input.kind)) {
        throw new Error("Invalid project type.");
    }

    if (!["published", "draft", "archived"].includes(input.state)) {
        throw new Error("Invalid project visibility.");
    }

    if (!["verified", "needs-review"].includes(input.verification)) {
        throw new Error("Invalid verification status.");
    }

    if (
        !Number.isSafeInteger(input.sort_order) ||
        !Number.isSafeInteger(input.featured_order)
    ) {
        throw new Error("Project ordering values must be valid numbers.");
    }
    if (typeof input.featured !== "boolean" || typeof input.current_build !== "boolean") {
        throw new Error("Invalid project flags.");
    }

    if (
        !input.data ||
        typeof input.data !== "object" ||
        Array.isArray(input.data)
    ) {
        throw new Error("Project data must be a JSON object.");
    }

    return {
        ...input,
        title,
        slug,
        data: (input.kind === "case-study" ? caseStudyDataSchema : engineeringDataSchema).parse(input.data),
    };
}

export async function getProject(slug: string) {
    if (!slug || slug === "new") {
        throw new Error("A valid project slug is required.");
    }

    const supabase = await getAdminClient();

    const { data, error } = await supabase
        .from("projects")
        .select("*")
        .eq("slug", slug)
        .single();

    if (error) {
        throw new Error(`Could not load project: ${error.message}`);
    }

    return { ...data, verification: getProjectVerification(data.data) };
}

export async function saveProject(input: {
    slug?: string;
    project: ProjectInput;
}) {
    const { verification, ...fields } = validateProject(input.project);
    // The deployed schema stores project-specific fields in its existing JSON column.
    const project = { ...fields, data: { ...fields.data, verification } };
    const supabase = await getAdminClient();

    if (input.slug) {
        const { data: previous, error: previousError } = await supabase
            .from("projects")
            .select("slug,title,kind,state,featured,featured_order,current_build,sort_order,data")
            .eq("slug", input.slug)
            .maybeSingle();
        if (previousError) throw new Error("Could not verify the existing project before saving.");
        if (!previous) throw new Error("Project was not found or could not be updated.");
        const changed = projectChanged(previous as Record<string, unknown>, project);
        const updatePayload: ProjectUpdate = project;

        const { data, error } = await supabase
            .from("projects")
            .update(updatePayload)
            .eq("slug", input.slug)
            .select("slug")
            .single();

        if (error) {
            throw new Error(`Could not update project: ${error.message}`);
        }

        const cacheInvalidated = revalidateProject([input.slug, data.slug]);
        const urls = [
            ...(previous.state === "published" && (fields.state !== "published" || data.slug !== previous.slug) ? [`/work/${previous.slug}`] : []),
            ...(fields.state === "published" ? [`/work/${data.slug}`] : []),
        ];
        const indexNow: IndexNowResult = urls.length && changed
            ? cacheInvalidated ? await notifyIndexNow(urls) : { submitted: false, reason: "cache-not-invalidated" }
            : { submitted: false, reason: "disabled" };
        return { slug: data.slug, cacheInvalidated, indexNow };
    }

    const insertPayload: ProjectInsert = project;

    const { data, error } = await supabase
        .from("projects")
        .insert(insertPayload)
        .select("slug")
        .single();

    if (error) {
        throw new Error(`Could not create project: ${error.message}`);
    }

    const cacheInvalidated = revalidateProject([data.slug]);
    const indexNow: IndexNowResult = fields.state === "published"
        ? cacheInvalidated ? await notifyIndexNow([`/work/${data.slug}`]) : { submitted: false, reason: "cache-not-invalidated" }
        : { submitted: false, reason: "disabled" };
    return { slug: data.slug, cacheInvalidated, indexNow };
}

export async function deleteProject(slug: string) {
    if (!slug || slug === "new") {
        throw new Error("A valid project slug is required.");
    }

    const supabase = await getAdminClient();

    const { data: existing, error: lookupError } = await supabase
        .from("projects")
        .select("state")
        .eq("slug", slug)
        .maybeSingle();
    if (lookupError) throw new Error("Could not verify project status before deleting it.");
    if (!existing) throw new Error("Project was not found or could not be deleted.");

    const { data, error } = await supabase
        .from("projects")
        .delete()
        .eq("slug", slug)
        .select("slug")
        .single();

    if (error) {
        throw new Error(`Could not delete project: ${error.message}`);
    }

    if (!data) {
        throw new Error("Project was not found or could not be deleted.");
    }

    const cacheInvalidated = revalidateProject([slug]);
    const indexNow: IndexNowResult = existing.state === "published"
        ? cacheInvalidated ? await notifyIndexNow([`/work/${slug}`]) : { submitted: false, reason: "cache-not-invalidated" }
        : { submitted: false, reason: "disabled" };
    return { ok: true as const, cacheInvalidated, indexNow };
}
