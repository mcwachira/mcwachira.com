"use server";

import { revalidatePath, updateTag } from "next/cache";
import { getAdminClient } from "@/integrations/supabase/admin";
import type { Database, Json } from "@/integrations/supabase/types";
import { caseStudyDataSchema, engineeringDataSchema, getProjectVerification } from "./project-data";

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

        updateTag("public-projects");

        revalidatePath("/admin");
        revalidatePath("/admin/projects");
        revalidatePath(`/admin/projects/${input.slug}`);
        revalidatePath(`/admin/projects/${data.slug}`);
        revalidatePath("/");
        revalidatePath("/work");
        revalidatePath("/sitemap.xml");
        revalidatePath(`/work/${input.slug}`);
        revalidatePath(`/work/${data.slug}`);

        return { slug: data.slug };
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

    updateTag("public-projects");

    revalidatePath("/admin");
    revalidatePath("/admin/projects");
    revalidatePath("/");
    revalidatePath("/work");
    revalidatePath("/sitemap.xml");

    return { slug: data.slug };
}

export async function deleteProject(slug: string) {
    if (!slug || slug === "new") {
        throw new Error("A valid project slug is required.");
    }

    const supabase = await getAdminClient();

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

    updateTag("public-projects");

    revalidatePath("/admin");
    revalidatePath("/admin/projects");
    revalidatePath("/");
    revalidatePath("/work");
    revalidatePath("/sitemap.xml");
    revalidatePath(`/work/${slug}`);

    return { ok: true as const };
}
