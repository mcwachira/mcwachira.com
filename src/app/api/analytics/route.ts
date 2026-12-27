import { createClient } from "@/integrations/supabase/server";
import { createPrivilegedClient } from "@/integrations/supabase/privileged";
import { consumeRateLimit } from "@/lib/rate-limit";
import { getContentIdentity, isValidAnalyticsEvent } from "@/lib/analytics-validation";

async function readSmallBody(request: Request) {
    const reader = request.body?.getReader();
    if (!reader) return null;
    const chunks: Uint8Array[] = [];
    let length = 0;
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > 2048) {
            await reader.cancel();
            return null;
        }
        chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return new TextDecoder().decode(bytes);
}

export async function POST(request: Request) {
    if (process.env.NODE_ENV !== "production") return new Response(null, { status: 204 });
    const hasAnalyticsConsent = request.headers.get("cookie")
        ?.split(";")
        .some((part) => part.trim() === "portfolio-analytics-consent=accepted");
    if (!hasAnalyticsConsent) return new Response(null, { status: 204 });
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
        return new Response(null, { status: 415 });
    }
    const origin = request.headers.get("origin");
    try {
        if (!origin || new URL(origin).origin !== new URL(request.url).origin) return new Response(null, { status: 403 });
    } catch {
        return new Response(null, { status: 403 });
    }
    const userAgent = request.headers.get("user-agent") ?? "";
    if (/(?:bot|crawler|spider|slurp|headlesschrome|lighthouse|pagespeed|prerender)/i.test(userAgent)) {
        return new Response(null, { status: 204 });
    }

    let input: unknown;
    try {
        const raw = await readSmallBody(request);
        if (!raw) return new Response(null, { status: 413 });
        input = JSON.parse(raw);
    } catch {
        return new Response(null, { status: 400 });
    }
    if (!isValidAnalyticsEvent(input)) return new Response(null, { status: 400 });

    const limits = [
        consumeRateLimit(`analytics-session:${input.sessionId}`, 120, 60_000),
        consumeRateLimit(`analytics-visitor:${input.visitorId}`, 1000, 86_400_000),
    ];
    if (limits.some((limit) => !limit.allowed)) return new Response(null, { status: 429 });

    try {
        const secretKey = process.env.SUPABASE_SECRET_KEY;
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        // Fail closed when the server-only ingestion credential is not
        // configured. A publishable key cannot enforce route-level rate limits.
        if (!secretKey || !supabaseUrl) return new Response(null, { status: 204 });

        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
            const { data: isAdmin, error } = await supabase.rpc("has_role", { _user_id: user.id, _role: "admin" });
            if (error || isAdmin) return new Response(null, { status: 204 });
        }
        const writer = createPrivilegedClient();
        const content = getContentIdentity(input.path)
            ?? (input.contentType && input.contentSlug ? { contentType: input.contentType, contentSlug: input.contentSlug } : null);
        const { error } = await writer.from("analytics_events").insert({
            id: input.eventId,
            visitor_id: input.visitorId,
            session_id: input.sessionId,
            path: input.path,
            referrer_domain: input.eventType === "page_view" ? input.referrerDomain : null,
            event_type: input.eventType,
            content_type: content?.contentType ?? null,
            content_slug: content?.contentSlug ?? null,
            target_type: input.eventType === "outbound_click" ? input.targetType : null,
        });
        if (error) return new Response(null, { status: 204 });
    } catch {
        // Analytics is optional and must never affect public page availability.
        return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 204 });
}
