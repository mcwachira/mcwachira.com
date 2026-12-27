"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { getAnalyticsTargetType } from "@/lib/analytics-validation";

const CONSENT_KEY = "portfolio-analytics-consent";
const VISITOR_KEY = "portfolio-analytics-visitor";
const SESSION_KEY = "portfolio-analytics-session";
const CONSENT_EVENT = "portfolio-analytics-consent-change";
const uuidPattern = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

function getOrCreateId(storage: Storage, key: string) {
    const current = storage.getItem(key);
    if (current && uuidPattern.test(current)) return current;
    const id = crypto.randomUUID();
    storage.setItem(key, id);
    return id;
}

function isPrivatePath(path: string) {
    return /^\/(admin|auth|api)(\/|$)/i.test(path);
}

function contentFromPath(path: string) {
    const match = /^\/(work|writing)\/([a-z\d]+(?:-[a-z\d]+)*)$/i.exec(path);
    if (!match) return null;
    return { contentType: match[1].toLowerCase() === "work" ? "project" as const : "article" as const, contentSlug: match[2].toLowerCase() };
}

function contentFromProjectCard(anchor: HTMLAnchorElement) {
    const card = anchor.closest("article, li");
    if (!card) return null;
    const links = card.querySelectorAll<HTMLAnchorElement>("a[href]");
    for (const link of links) {
        try {
            const url = new URL(link.href, window.location.origin);
            if (url.origin !== window.location.origin) continue;
            const content = contentFromPath(url.pathname);
            if (content) return content;
        } catch {
            // Ignore malformed or non-URL card links.
        }
    }
    return null;
}

function getIdentifiers() {
    return {
        visitorId: getOrCreateId(window.localStorage, VISITOR_KEY),
        sessionId: getOrCreateId(window.sessionStorage, SESSION_KEY),
    };
}

function sendEvent(event: Record<string, unknown>) {
    void fetch("/api/analytics", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ eventId: crypto.randomUUID(), ...getIdentifiers(), ...event }),
        keepalive: true,
    }).catch(() => undefined);
}

export default function AnalyticsConsent() {
    const pathname = usePathname();
    const consent = useSyncExternalStore(
        (notify) => {
            window.addEventListener("storage", notify);
            window.addEventListener(CONSENT_EVENT, notify);
            return () => {
                window.removeEventListener("storage", notify);
                window.removeEventListener(CONSENT_EVENT, notify);
            };
        },
        () => {
            const saved = window.localStorage.getItem(CONSENT_KEY);
            return saved === "accepted" || saved === "declined" ? saved : "unknown";
        },
        () => "unknown",
    );
    const lastTrackedPath = useRef<string | null>(null);

    useEffect(() => {
        if (consent === "accepted" && !document.cookie.split(";").some((part) => part.trim() === `${CONSENT_KEY}=accepted`)) {
            document.cookie = `${CONSENT_KEY}=accepted; Path=/; Max-Age=15552000; SameSite=Lax${window.location.protocol === "https:" ? "; Secure" : ""}`;
        }
        if (consent !== "accepted" || !pathname || isPrivatePath(pathname) || lastTrackedPath.current === pathname) return;
        lastTrackedPath.current = pathname;
        let referrerDomain: string | null = null;
        try {
            const source = document.referrer ? new URL(document.referrer) : null;
            if (source && source.origin !== window.location.origin && source.protocol === "https:") {
                referrerDomain = source.hostname.toLowerCase().replace(/^www\./, "");
            }
        } catch {
            referrerDomain = null;
        }
        sendEvent({ eventType: "page_view", path: pathname, referrerDomain });

        function onContactSubmitted() {
            if (pathname !== "/contact") return;
            sendEvent({ eventType: "contact_submit", path: "/contact", referrerDomain: null });
        }

        function onOutboundClick(event: MouseEvent) {
            if (!(event.target instanceof Element)) return;
            const anchor = event.target.closest<HTMLAnchorElement>("a[href]");
            if (!anchor || anchor.hasAttribute("download")) return;
            let destination: URL;
            try {
                destination = new URL(anchor.href, window.location.origin);
            } catch {
                return;
            }
            if ((destination.protocol !== "http:" && destination.protocol !== "https:") || destination.origin === window.location.origin) return;
            const currentContent = contentFromPath(pathname);
            const cardContent = currentContent ?? contentFromProjectCard(anchor);
            const markedTarget = anchor.dataset.analyticsTarget;
            const targetType = getAnalyticsTargetType(destination.hostname, markedTarget);
            sendEvent({
                eventType: "outbound_click",
                path: pathname,
                referrerDomain: null,
                targetType,
                ...(cardContent ?? {}),
            });
        }
        document.addEventListener("click", onOutboundClick, true);
        window.addEventListener("portfolio-contact-submitted", onContactSubmitted);
        return () => {
            document.removeEventListener("click", onOutboundClick, true);
            window.removeEventListener("portfolio-contact-submitted", onContactSubmitted);
        };
    }, [consent, pathname]);

    function choose(value: "accepted" | "declined") {
        window.localStorage.setItem(CONSENT_KEY, value);
        document.cookie = `${CONSENT_KEY}=${value}; Path=/; Max-Age=15552000; SameSite=Lax${window.location.protocol === "https:" ? "; Secure" : ""}`;
        if (value === "declined") {
            window.localStorage.removeItem(VISITOR_KEY);
            window.sessionStorage.removeItem(SESSION_KEY);
        }
        window.dispatchEvent(new Event(CONSENT_EVENT));
    }

    if (consent !== "unknown") return null;

    return (
        <aside aria-label="Anonymous analytics choice" className="fixed inset-x-3 bottom-3 z-30 mx-auto max-w-xl border border-border bg-background p-4 text-foreground shadow-lg sm:inset-x-auto sm:right-5 sm:bottom-5">
            <p className="text-sm font-medium">Anonymous usage measurement</p>
            <p className="mt-1 text-sm text-muted-foreground">
                If you allow it, this site stores random visitor and session IDs, page paths, coarse referring domains, outbound link categories, successful contact-form submissions and event times. It does not collect your name, message or IP address. Counts are estimates; you can decline.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => choose("accepted")} className="press edge bg-accent px-3 py-2 font-mono text-xs uppercase tracking-[0.1em] text-accent-foreground">Allow anonymous analytics</button>
                <button type="button" onClick={() => choose("declined")} className="press edge px-3 py-2 font-mono text-xs uppercase tracking-[0.1em]">Decline</button>
            </div>
        </aside>
    );
}
