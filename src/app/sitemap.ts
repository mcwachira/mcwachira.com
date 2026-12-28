import { MetadataRoute } from "next";
import { listProjects } from "@/lib/content.functions";
import { getAllArticles, GitHubContentError } from "@/lib/writing";
import { hasIndexableProjectSummary } from "@/lib/seo/indexability";
import { genuineModifiedDate } from "@/lib/seo/structured-data";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const baseUrl = "https://www.mcwachira.com";

    let articles: Awaited<ReturnType<typeof getAllArticles>> = [];
    try {
        articles = await getAllArticles();
    } catch (error) {
        if (error instanceof GitHubContentError) {
            // Upstream error - log but don't fail the build; return empty array
            // Stale cache will be served on subsequent requests if available
            console.warn("Failed to fetch articles for sitemap:", error.message);
            articles = [];
        } else {
            throw error;
        }
    }

    const projects = await listProjects();

    const indexableProjects = projects.filter((project) => {
        const data = project.data && typeof project.data === "object" && !Array.isArray(project.data)
            ? project.data as Record<string, unknown>
            : {};
        return hasIndexableProjectSummary(project.title, data.summary);
    });

    const projectUrls: MetadataRoute.Sitemap = indexableProjects.map((project) => ({
        url: `${baseUrl}/work/${project.slug}`,
        lastModified: project.updated_at ? new Date(project.updated_at) : undefined,
        changeFrequency: "monthly",
        priority: project.featured ? 0.8 : 0.6,
    }));

    const postUrls: MetadataRoute.Sitemap = articles.map((article) => {
        // A publication date is not a modification timestamp. Omit lastmod
        // unless the source records a valid later update date.
        const updatedAt = genuineModifiedDate(article.updatedAt, article.date);
        return {
            url: `${baseUrl}/writing/${article.slug}`,
            lastModified: updatedAt ? new Date(updatedAt) : undefined,
            changeFrequency: "monthly",
            priority: 0.7,
        };
    });

    const staticUrls: MetadataRoute.Sitemap = [
        {
            url: baseUrl,
            changeFrequency: "weekly",
            priority: 1.0,
        },
        {
            url: `${baseUrl}/about`,
            changeFrequency: "monthly",
            priority: 0.8,
        },
        {
            url: `${baseUrl}/work`,
            changeFrequency: "weekly",
            priority: 0.9,
        },
        {
            url: `${baseUrl}/writing`,
            changeFrequency: "weekly",
            priority: 0.9,
        },
        {
            url: `${baseUrl}/contact`,
            changeFrequency: "monthly",
            priority: 0.7,
        },
    ];

    return [...staticUrls, ...projectUrls, ...postUrls];
}
