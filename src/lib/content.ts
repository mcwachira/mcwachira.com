
import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";

import {
    listProjects,
    listExperiences,
    listSkills,
    getSettings,
} from "./content.functions";
import { getAllArticles, getArticleBySlug, GitHubContentError } from "./writing";

import type { Project, EngineeringProject } from "@/data/site";
import { caseStudyDataSchema, engineeringDataSchema, getProjectVerification } from "./project-data";

const settingsSchema = z.object({
    statement: z.string().optional(), currentLine: z.string().optional(),
    metrics: z.array(z.object({ value: z.string(), label: z.string() })).optional(),
    contactHeading: z.string().optional(), contactBody: z.string().optional(),
    homeTitle: z.string().optional(), homeDescription: z.string().optional(),
    ogTitle: z.string().optional(), ogDescription: z.string().optional(),
});
export type SiteSettings = z.infer<typeof settingsSchema>;

function toSettings(data: unknown): SiteSettings {
    const result = settingsSchema.safeParse(data ?? {});
    if (result.success) return result.data;
    console.error("Invalid public site settings; using profile defaults.");
    return {};
}

type ProjectRow = Awaited<ReturnType<typeof listProjects>>[number];

export function toCaseStudy(row: ProjectRow): Project {
    return {
        ...caseStudyDataSchema.parse(row.data ?? {}),
        slug: row.slug,
        title: row.title,
        featured: row.featured,
    };
}

export function toBuild(row: ProjectRow): EngineeringProject {
    return {
        ...engineeringDataSchema.parse(row.data ?? {}),
        slug: row.slug,
        title: row.title,
        featured: row.featured,
        featuredOrder: row.featured_order ?? 0,
        sortOrder: row.sort_order,
        currentBuild: row.current_build,
        verification: getProjectVerification(row.data),
        state: "published",
    };
}

export const projectsQuery = queryOptions({
    queryKey: ["projects"],
    queryFn: async () => {
        const rows = await listProjects();

        return {
            cases: rows
                .filter((row) => row.kind === "case-study")
                .map(toCaseStudy),

            builds: rows
                .filter((row) => row.kind === "engineering")
                .map(toBuild),
        };
    },
});

export const postsQuery = queryOptions({
    queryKey: ["posts"],
    queryFn: () => getAllArticles(),
});

export const postQuery = (slug: string) =>
    queryOptions({
        queryKey: ["post", slug],
        queryFn: () => getArticleBySlug(slug),
    });

export const experiencesQuery = queryOptions({
    queryKey: ["experiences"],
    queryFn: async () => {
        const experiences = await listExperiences();

        return experiences.map((experience) => ({
            ...experience,
            achievements: Array.isArray(experience.achievements)
                ? (experience.achievements as string[])
                : [],
        }));
    },
});

export const skillsQuery = queryOptions({
    queryKey: ["skills"],
    queryFn: () => listSkills(),
});

export const settingsQuery = queryOptions({
    queryKey: ["settings"],
    queryFn: async (): Promise<SiteSettings> => {
        return toSettings(await getSettings());
    },
});

/**
 * Loads and prepares all data required by the homepage.
 *
 * This deliberately calls the server functions directly instead of using
 * QueryClient.fetchQuery(), avoiding QueryClient timestamps during
 * Next.js static prerendering.
 */

export async function getHomeContent() {
    let posts: Awaited<ReturnType<typeof getAllArticles>> = [];
    try {
        posts = await getAllArticles();
    } catch (error) {
        if (error instanceof GitHubContentError) {
            console.warn("Failed to fetch posts for homepage:", error.message);
            posts = [];
        } else {
            throw error;
        }
    }

    const [projectRows, experiences, settings] = await Promise.all([
        listProjects().catch(() => {
            console.error("Homepage projects are temporarily unavailable.");
            return [];
        }),
        listExperiences(),
        getSettings(),
    ]);

    return {
        projects: {
            cases: projectRows
                .filter((row) => row.kind === "case-study")
                .map(toCaseStudy),

            builds: projectRows
                .filter((row) => row.kind === "engineering")
                .map(toBuild),
        },
        posts,

        experiences: experiences.map((experience) => ({
            ...experience,
            achievements: Array.isArray(experience.achievements)
                ? (experience.achievements as string[])
                : [],
        })),

        settings: toSettings(settings),
    };
}
