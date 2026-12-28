import { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
    const baseUrl = "https://www.mcwachira.com";
    // Private pages remain protected by the application auth boundary. The
    // disallow only reduces crawler requests; /auth stays crawlable so its
    // noindex directive can be observed after redirects.
    const blockedPaths = ["/admin", "/admin/", "/api", "/api/"];
    const searchAgents = [
        "Googlebot",
        "Bingbot",
        "OAI-SearchBot",
        "PerplexityBot",
        "Claude-SearchBot",
        "Applebot",
    ];
    const trainingAgents = [
        "GPTBot",
        "ClaudeBot",
        "CCBot",
        "Google-Extended",
        "Applebot-Extended",
    ];
    const userRequestedAgents = ["ChatGPT-User", "Perplexity-User", "Claude-User"];

    return {
        rules: [
            {
                userAgent: "*",
                allow: "/",
                disallow: blockedPaths,
            },
            ...searchAgents.map((userAgent) => ({
                userAgent,
                allow: "/",
                disallow: blockedPaths,
            })),
            ...userRequestedAgents.map((userAgent) => ({
                userAgent,
                allow: "/",
                disallow: blockedPaths,
            })),
            ...trainingAgents.map((userAgent) => ({
                userAgent,
                disallow: "/",
            })),
        ],
        sitemap: `${baseUrl}/sitemap.xml`,
    };
}
