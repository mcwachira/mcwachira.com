import { profile } from "@/data/site";

export const SITE_ORIGIN = "https://www.mcwachira.com";
export const PERSON_ID = `${SITE_ORIGIN}/#person`;
export const WEBSITE_ID = `${SITE_ORIGIN}/#website`;

type Entity = Record<string, unknown>;

export function personEntity(): Entity {
    return {
        "@type": "Person",
        "@id": PERSON_ID,
        name: profile.name,
        jobTitle: profile.title,
        url: `${SITE_ORIGIN}/`,
        email: `mailto:${profile.email}`,
        sameAs: [profile.linkedin, profile.github],
        address: {
            "@type": "PostalAddress",
            addressLocality: "Nairobi",
            addressCountry: "KE",
        },
        knowsAbout: profile.specialisms,
    };
}

export function websiteEntity(): Entity {
    return {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        name: profile.name,
        url: `${SITE_ORIGIN}/`,
        inLanguage: "en-KE",
        publisher: { "@id": PERSON_ID },
        creator: { "@id": PERSON_ID },
    };
}

export function webPageEntity(url: string, name: string, mainEntity?: Entity): Entity {
    return {
        "@type": "WebPage",
        "@id": `${url}#webpage`,
        url,
        name,
        isPartOf: { "@id": WEBSITE_ID },
        ...(mainEntity ? { mainEntity } : {}),
    };
}

export function profilePageEntity(url: string, name: string): Entity {
    return {
        "@type": "ProfilePage",
        "@id": `${url}#webpage`,
        url,
        name,
        isPartOf: { "@id": WEBSITE_ID },
        mainEntity: { "@id": PERSON_ID },
    };
}

export function breadcrumbEntity(url: string, items: Array<{ name: string; url: string }>): Entity {
    return {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: items.map((item, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: item.name,
            item: item.url,
        })),
    };
}

function isoDate(value?: string): string | undefined {
    if (!value?.trim()) return undefined;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function safePublicImageUrl(value?: string): string | undefined {
    if (!value?.trim()) return undefined;
    try {
        const url = new URL(value, SITE_ORIGIN);
        if (url.protocol !== "https:") return undefined;
        return url.toString();
    } catch {
        return undefined;
    }
}

export function genuineModifiedDate(updatedAt?: string, publishedAt?: string, now?: Date): string | undefined {
    const updated = isoDate(updatedAt);
    if (!updated) return undefined;
    const updatedTime = Date.parse(updated);
    const published = isoDate(publishedAt);
    if (now && updatedTime > now.getTime()) return undefined;
    if (published && updatedTime <= Date.parse(published)) return undefined;
    return updated;
}

export function articleEntity(input: {
    url: string;
    title: string;
    description: string;
    datePublished: string;
    dateModified?: string;
    image?: string;
    tags?: string[];
    pageId?: string;
}): Entity {
    const image = safePublicImageUrl(input.image);
    return {
        "@type": "BlogPosting",
        "@id": `${input.url}#article`,
        headline: input.title,
        description: input.description,
        url: input.url,
        datePublished: isoDate(input.datePublished),
        ...(input.dateModified ? { dateModified: isoDate(input.dateModified) } : {}),
        ...(image ? { image } : {}),
        ...(input.tags?.length ? { keywords: input.tags } : {}),
        author: { "@id": PERSON_ID },
        publisher: { "@id": PERSON_ID },
        isPartOf: { "@id": WEBSITE_ID },
        mainEntityOfPage: { "@id": input.pageId ?? `${input.url}#webpage` },
    };
}

export function projectEntity(input: {
    url: string;
    title: string;
    description: string;
    kind: "case-study" | "engineering";
    codeRepository?: string;
    technologies?: string[];
    pageId?: string;
}): Entity {
    const sourceCode = input.kind === "engineering" && Boolean(input.codeRepository);
    const languages = new Set(["JavaScript", "TypeScript", "Node.js", "Python", "PHP", "Go", "Java", "C#", "C++", "Ruby", "Rust", "Kotlin", "Swift"]);
    const programmingLanguages = input.technologies?.filter((technology) => languages.has(technology)) ?? [];
    return {
        "@type": sourceCode ? "SoftwareSourceCode" : "CreativeWork",
        "@id": `${input.url}#project`,
        name: input.title,
        description: input.description,
        url: input.url,
        ...(sourceCode ? { codeRepository: input.codeRepository, sameAs: [input.codeRepository] } : {}),
        ...(sourceCode && programmingLanguages.length ? { programmingLanguage: programmingLanguages } : {}),
        ...(input.technologies?.length ? { keywords: input.technologies } : {}),
        creator: { "@id": PERSON_ID },
        author: { "@id": PERSON_ID },
        isPartOf: { "@id": WEBSITE_ID },
        mainEntityOfPage: { "@id": input.pageId ?? `${input.url}#webpage` },
    };
}

export function entityGraph(...entities: Entity[]): { "@context": string; "@graph": Entity[] } {
    return {
        "@context": "https://schema.org",
        "@graph": [personEntity(), websiteEntity(), ...entities],
    };
}

export function serializeStructuredData(value: unknown): string {
    const json = JSON.stringify(value);
    if (json === undefined) throw new TypeError("Structured data must be JSON serializable.");
    return json
        .replace(/</g, "\\u003c")
        .replace(/\u2028/g, "\\u2028")
        .replace(/\u2029/g, "\\u2029");
}
