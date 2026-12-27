export type AnalyticsEventType = "page_view" | "outbound_click" | "contact_submit";
export type AnalyticsTargetType = "github" | "live" | "external";
export type PublicContentType = "project" | "article";

export type AnalyticsEventInput = {
    eventId: string;
    eventType: AnalyticsEventType;
    visitorId: string;
    sessionId: string;
    path: string;
    referrerDomain: string | null;
    targetType?: AnalyticsTargetType;
    contentType?: PublicContentType;
    contentSlug?: string;
};

const uuidPattern = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const domainPattern = /^(?=.{1,253}$)(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?)(?:\.(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?))*$/i;
const slugPattern = /^[a-z\d]+(?:-[a-z\d]+)*$/;
const allowedKeys = new Set(["eventId", "eventType", "visitorId", "sessionId", "path", "referrerDomain", "targetType", "contentType", "contentSlug"]);

export function getContentIdentity(path: string): { contentType: PublicContentType; contentSlug: string } | null {
    const match = /^\/(work|writing)\/([a-z\d]+(?:-[a-z\d]+)*)$/i.exec(path);
    if (!match) return null;
    return { contentType: match[1].toLowerCase() === "work" ? "project" : "article", contentSlug: match[2].toLowerCase() };
}

export function getAnalyticsTargetType(hostname: string, markedTarget?: string | null): AnalyticsTargetType {
    if (markedTarget === "github" || markedTarget === "live") return markedTarget;
    return /(^|\.)github\.com$/i.test(hostname) ? "github" : "external";
}

export function isValidAnalyticsEvent(value: unknown): value is AnalyticsEventInput {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const data = value as Record<string, unknown>;
    if (Object.keys(data).some((key) => !allowedKeys.has(key))) return false;
    if (typeof data.eventId !== "string" || !uuidPattern.test(data.eventId)) return false;
    if (data.eventType !== "page_view" && data.eventType !== "outbound_click" && data.eventType !== "contact_submit") return false;
    if (typeof data.visitorId !== "string" || !uuidPattern.test(data.visitorId)) return false;
    if (typeof data.sessionId !== "string" || !uuidPattern.test(data.sessionId)) return false;
    if (typeof data.path !== "string" || data.path.length > 500 || !data.path.startsWith("/") || data.path.startsWith("//")) return false;
    if (/[?#\\\u0000-\u001f]/.test(data.path) || data.path.split("/").some((part) => part === "." || part === "..")) return false;
    if (/^\/(admin|auth|api)(\/|$)/i.test(data.path)) return false;
    if (data.referrerDomain !== null && (typeof data.referrerDomain !== "string" || !domainPattern.test(data.referrerDomain))) return false;

    if (data.eventType === "page_view") return data.targetType === undefined && data.contentType === undefined && data.contentSlug === undefined;
    if (data.eventType === "contact_submit") {
        return data.path === "/contact" && data.referrerDomain === null && data.targetType === undefined
            && data.contentType === undefined && data.contentSlug === undefined;
    }
    if ((data.targetType !== "github" && data.targetType !== "live" && data.targetType !== "external") || data.referrerDomain !== null) return false;
    if (data.contentType === undefined && data.contentSlug === undefined) return true;
    return (data.contentType === "project" || data.contentType === "article")
        && typeof data.contentSlug === "string" && slugPattern.test(data.contentSlug);
}

/** Kept as a source-compatible name for existing regression-test imports. */
export const isValidPageView = isValidAnalyticsEvent;
