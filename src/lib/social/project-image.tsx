import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";
import { profile } from "@/data/site";
import { listProjects } from "@/lib/content.functions";

export const projectImageSize = { width: 1200, height: 630 };
export const projectImageAlt = "Charles Wachira engineering project case study";

export async function renderProjectImage(slug: string) {
    const row = (await listProjects()).find((project) => project.slug === slug);
    if (!row) notFound();

    const data = row.data && typeof row.data === "object" && !Array.isArray(row.data)
        ? row.data
        : {};
    const category = typeof data.category === "string" ? data.category : "Software engineering";

    return new ImageResponse(
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: "100%", height: "100%", padding: 62, background: "#111316", color: "#f5f3ed", border: "16px solid #b7ed20" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 25 }}>
                <span>mcwachira.com</span><span>{profile.location}</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
                <div style={{ fontSize: 25, color: "#b7ed20" }}>{category}</div>
                <div style={{ fontSize: row.title.length > 35 ? 58 : 76, fontWeight: 700, letterSpacing: -2, lineHeight: 1.08 }}>{row.title}</div>
                <div style={{ fontSize: 29, color: "#d3d1ca" }}>Engineering case study by {profile.name}</div>
            </div>
            <div style={{ fontSize: 24, color: "#b7ed20" }}>Software engineering · Systems integration · Business automation</div>
        </div>,
        projectImageSize,
    );
}
