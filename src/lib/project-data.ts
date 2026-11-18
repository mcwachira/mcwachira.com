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
    github: url, live: url.optional(),
}).catchall(z.json());
