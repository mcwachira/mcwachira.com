import { z } from "zod";
import type { Verification } from "@/data/site";

export function getProjectVerification(data: unknown): Verification {
    return data && typeof data === "object" && "verification" in data && data.verification === "verified"
        ? "verified" : "needs-review";
}

const text = z.string().default("");
const strings = z.array(z.string()).default([]);
const url = z.string().refine(value => {
    if (!value) return true;
    try { return ["http:", "https:"].includes(new URL(value).protocol); } catch { return false; }
}, "Use an HTTP or HTTPS URL.").default("");
const imagePath = z.string().refine(value => {
    if (!value) return true;
    if (/^\/images\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(?:png|jpe?g|webp|avif|svg)$/i.test(value)) return true;
    try {
        const url = new URL(value);
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        return Boolean(supabaseUrl && url.protocol === "https:" && url.hostname === new URL(supabaseUrl).hostname && /^\/storage\/v1\/object\/public\/project-media\/projects\/[a-z0-9-]+\/[a-f0-9-]+\.(?:png|jpe?g|webp)$/i.test(url.pathname));
    } catch {
        return false;
    }
}, "Use a safe same-origin /images path or a project-media URL from this Supabase project.");
const common = {
    no: text, category: text, summary: text, technologies: strings, flow: strings,
    span: z.enum(["lg:col-span-5", "lg:col-span-6", "lg:col-span-7", "lg:col-span-12"]).default("lg:col-span-6"),
};

export const caseStudyDataSchema = z.object({
    ...common, client: text, type: text, year: text, role: text, problem: text,
    approach: strings, decisions: strings, outcomes: strings,
}).catchall(z.json());

export const engineeringDataSchema = z.object({
    ...common, categories: strings, statusLabel: text, provenance: text,
    detail: z.string().optional(), features: z.array(z.string()).optional(),
    image: imagePath.optional(),
    images: z.array(z.object({ src: imagePath, alt: z.string().trim().min(1).max(300) })).max(12).optional(),
    imageAlt: z.string().trim().min(1).max(300).optional(),
    accessNote: z.string().trim().min(1).max(200).optional(),
    caseStudy: z.object({
        problem: z.string(),
        challenges: strings,
        decisions: strings,
        reliability: strings,
        security: strings,
        verification: strings,
        outcomes: strings,
        relatedSlugs: strings,
    }).optional(),
    github: url, live: url.optional(),
}).catchall(z.json()).superRefine((data, context) => {
    if (data.image && !data.imageAlt?.trim()) {
        context.addIssue({ code: "custom", path: ["imageAlt"], message: "Add alternative text when a project image is set." });
    }
});
