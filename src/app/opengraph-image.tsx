import { ImageResponse } from "next/og";
import { profile } from "@/data/site";

export const alt = "Charles Wachira — Software Engineer and Automation Specialist";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function SocialImage() {
    return new ImageResponse(
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: "100%", height: "100%", padding: 64, background: "#111316", color: "#f5f3ed", border: "16px solid #b7ed20" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24 }}><span>www.mcwachira.com</span><span>{profile.location}</span></div>
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <div style={{ fontSize: 90, fontWeight: 700, letterSpacing: -4 }}>{profile.name}</div>
                <div style={{ fontSize: 36, color: "#b7ed20" }}>Software Engineer &amp; Automation Specialist</div>
            </div>
            <div style={{ fontSize: 26 }}>Full-stack applications · CRM architecture · Integrations</div>
        </div>, size,
    );
}
