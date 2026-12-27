import "server-only";

import { getAdminClient } from "@/integrations/supabase/admin";
import {
    formatTrendLabel,
    getAnalyticsWindow,
    getNextTrendBucket,
    getPreviousAnalyticsWindow,
    getTrendBucketStart,
    type AnalyticsGrouping,
    type AnalyticsRange,
    type AnalyticsWindow,
} from "@/lib/analytics-period";
import { getContentIdentity, type PublicContentType } from "@/lib/analytics-validation";

export const ANALYTICS_SAMPLE_LIMIT = 10_000;

export type StoredAnalyticsEvent = {
    id: string;
    event_type: "page_view" | "outbound_click" | "contact_submit";
    path: string;
    visitor_id: string;
    session_id: string;
    referrer_domain: string | null;
    content_type: "project" | "article" | null;
    content_slug: string | null;
    target_type: "github" | "live" | "external" | null;
    created_at: string;
};

export type ContentAnalytics = {
    contentType: PublicContentType;
    slug: string;
    views: number;
    uniqueVisitors: number;
    outboundClicks: number;
    githubClicks: number;
    liveClicks: number;
    lastVisit: string | null;
};

export type TrendPoint = { key: string; label: string; views: number; uniqueVisitors: number };

function eventContent(event: StoredAnalyticsEvent) {
    if (event.content_type && event.content_slug) return { contentType: event.content_type, contentSlug: event.content_slug };
    return getContentIdentity(event.path);
}

export function aggregateContentAnalytics(events: StoredAnalyticsEvent[], contentType?: PublicContentType) {
    const records = new Map<string, { contentType: PublicContentType; slug: string; views: number; visitors: Set<string>; outboundClicks: number; githubClicks: number; liveClicks: number; lastVisit: string | null }>();
    for (const event of events) {
        const content = eventContent(event);
        if (!content || (contentType && content.contentType !== contentType)) continue;
        const key = `${content.contentType}:${content.contentSlug}`;
        let current = records.get(key);
        if (!current) {
            current = { contentType: content.contentType, slug: content.contentSlug, views: 0, visitors: new Set(), outboundClicks: 0, githubClicks: 0, liveClicks: 0, lastVisit: null };
            records.set(key, current);
        }
        if (event.event_type === "page_view") {
            current.views += 1;
            current.visitors.add(event.visitor_id);
            if (!current.lastVisit || event.created_at > current.lastVisit) current.lastVisit = event.created_at;
        } else if (event.event_type === "outbound_click") {
            current.outboundClicks += 1;
            if (event.target_type === "github") current.githubClicks += 1;
            if (event.target_type === "live") current.liveClicks += 1;
        }
    }
    return [...records.values()].map(({ visitors, ...record }) => ({ ...record, uniqueVisitors: visitors.size } satisfies ContentAnalytics))
        .sort((a, b) => b.views - a.views || b.uniqueVisitors - a.uniqueVisitors || a.slug.localeCompare(b.slug));
}

export function buildTrendSeries(events: StoredAnalyticsEvent[], window: AnalyticsWindow, grouping: AnalyticsGrouping): TrendPoint[] {
    const pageViews = events.filter((event) => event.event_type === "page_view");
    if (!pageViews.length) return [];
    const end = getTrendBucketStart(new Date(window.until), grouping);
    const firstObserved = pageViews.reduce((earliest, event) => event.created_at < earliest ? event.created_at : earliest, pageViews[0].created_at);
    let start = window.since ? getTrendBucketStart(new Date(window.since), grouping) : getTrendBucketStart(new Date(firstObserved), grouping);
    // Keep an all-time view bounded and honest when the collection spans years.
    // The sampled-data note in the report explains that this covers recent bins.
    const maxBuckets = grouping === "day" ? 370 : grouping === "week" ? 156 : 60;
    const buckets: Date[] = [];
    let bucketCount = 1;
    for (let cursor = new Date(start); cursor < end; cursor = getNextTrendBucket(cursor, grouping)) bucketCount += 1;
    if (bucketCount > maxBuckets) {
        start = new Date(end);
        for (let index = 1; index < maxBuckets; index += 1) {
            const previous = new Date(start);
            if (grouping === "month") previous.setUTCMonth(previous.getUTCMonth() - 1);
            else previous.setUTCDate(previous.getUTCDate() - (grouping === "week" ? 7 : 1));
            start = previous;
        }
    }
    for (let cursor = new Date(start); cursor <= end && buckets.length < maxBuckets; cursor = getNextTrendBucket(cursor, grouping)) buckets.push(cursor);
    const counts = new Map<string, { views: number; visitors: Set<string> }>();
    for (const event of pageViews) {
        const bucket = getTrendBucketStart(new Date(event.created_at), grouping).toISOString();
        const count = counts.get(bucket) ?? { views: 0, visitors: new Set<string>() };
        count.views += 1;
        count.visitors.add(event.visitor_id);
        counts.set(bucket, count);
    }
    return buckets.map((bucket) => {
        const key = bucket.toISOString();
        const count = counts.get(key);
        return { key, label: formatTrendLabel(bucket, grouping), views: count?.views ?? 0, uniqueVisitors: count?.visitors.size ?? 0 };
    });
}

function applyWindow<T extends { gte: (column: string, value: string) => T; lte: (column: string, value: string) => T }>(query: T, window: AnalyticsWindow) {
    return window.since ? query.gte("created_at", window.since).lte("created_at", window.until) : query.lte("created_at", window.until);
}

async function exactCount(
    supabase: Awaited<ReturnType<typeof getAdminClient>>,
    window: AnalyticsWindow,
    eventType?: "page_view" | "outbound_click" | "contact_submit",
    contentType?: PublicContentType,
    contentSlug?: string,
) {
    let query = supabase.from("analytics_events").select("id", { count: "exact", head: true });
    if (eventType) query = query.eq("event_type", eventType);
    if (contentType && contentSlug) query = query.eq("content_type", contentType).eq("content_slug", contentSlug);
    query = applyWindow(query, window);
    const result = await query;
    if (result.error) throw new Error("Could not load analytics. Confirm the reviewed analytics migration has been applied.");
    return result.count ?? 0;
}

export async function loadAnalyticsReport(options: {
    range: AnalyticsRange;
    grouping: AnalyticsGrouping;
    customFrom?: string;
    customTo?: string;
    contentType?: PublicContentType;
    contentSlug?: string;
    now?: Date;
}) {
    const supabase = await getAdminClient(true);
    const now = options.now ?? new Date();
    const window = getAnalyticsWindow(options.range, now, options.customFrom, options.customTo);
    const previousWindow = getPreviousAnalyticsWindow(options.range, window);
    let currentRowsQuery = supabase.from("analytics_events")
        .select("id,event_type,path,visitor_id,session_id,referrer_domain,content_type,content_slug,target_type,created_at")
        .order("created_at", { ascending: false })
        .limit(ANALYTICS_SAMPLE_LIMIT);
    if (options.contentType && options.contentSlug) {
        currentRowsQuery = currentRowsQuery.eq("content_type", options.contentType).eq("content_slug", options.contentSlug);
    }
    currentRowsQuery = applyWindow(currentRowsQuery, window);
    let previousPageRowsQuery = previousWindow
        ? supabase.from("analytics_events").select("visitor_id,session_id,event_type")
            .eq("event_type", "page_view").order("created_at", { ascending: false }).limit(ANALYTICS_SAMPLE_LIMIT)
        : null;
    if (previousPageRowsQuery && options.contentType && options.contentSlug) {
        previousPageRowsQuery = previousPageRowsQuery.eq("content_type", options.contentType).eq("content_slug", options.contentSlug);
    }
    if (previousPageRowsQuery && previousWindow) previousPageRowsQuery = applyWindow(previousPageRowsQuery, previousWindow);

    const [pageViews, outboundClicks, contactSubmissions, previousViews, previousClicks, previousContactSubmissions, totalEvents, currentRows, previousPageRows, oldestRows] = await Promise.all([
        exactCount(supabase, window, "page_view", options.contentType, options.contentSlug),
        exactCount(supabase, window, "outbound_click", options.contentType, options.contentSlug),
        exactCount(supabase, window, "contact_submit", options.contentType, options.contentSlug),
        previousWindow ? exactCount(supabase, previousWindow, "page_view", options.contentType, options.contentSlug) : Promise.resolve(null),
        previousWindow ? exactCount(supabase, previousWindow, "outbound_click", options.contentType, options.contentSlug) : Promise.resolve(null),
        previousWindow ? exactCount(supabase, previousWindow, "contact_submit", options.contentType, options.contentSlug) : Promise.resolve(null),
        exactCount(supabase, window, undefined, options.contentType, options.contentSlug),
        currentRowsQuery,
        previousPageRowsQuery ?? Promise.resolve({ data: [], error: null }),
        supabase.from("analytics_events").select("created_at").order("created_at", { ascending: true }).limit(1),
    ]);
    if (currentRows.error || previousPageRows.error || oldestRows.error) throw new Error("Could not load analytics events. Confirm the reviewed analytics migration has been applied.");

    const events = (currentRows.data ?? []) as StoredAnalyticsEvent[];
    const sampled = totalEvents > events.length;
    const filteredContent = events;
    const contentRecords = aggregateContentAnalytics(filteredContent, options.contentType);
    const pages = new Map<string, { views: number; visitors: Set<string> }>();
    const referrers = new Map<string, number>();
    for (const event of filteredContent) {
        if (event.event_type !== "page_view") continue;
        const page = pages.get(event.path) ?? { views: 0, visitors: new Set<string>() };
        page.views += 1;
        page.visitors.add(event.visitor_id);
        pages.set(event.path, page);
        if (event.referrer_domain) referrers.set(event.referrer_domain, (referrers.get(event.referrer_domain) ?? 0) + 1);
    }
    const rankedPages = [...pages.entries()].sort((a, b) => b[1].views - a[1].views || a[0].localeCompare(b[0])).slice(0, 10);
    const rankedReferrers = [...referrers.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10);
    const content = options.contentType ? contentRecords : aggregateContentAnalytics(filteredContent);
    const trend = buildTrendSeries(filteredContent, window, options.grouping);
    const uniqueVisitors = new Set(filteredContent.filter((event) => event.event_type === "page_view").map((event) => event.visitor_id)).size;
    const sessions = new Set(filteredContent.filter((event) => event.event_type === "page_view").map((event) => event.session_id)).size;
    const previousVisitorRows = previousPageRows.data ?? [];
    const previousUniqueVisitors = new Set(previousVisitorRows.map((event) => event.visitor_id)).size;
    const previousSessions = new Set(previousVisitorRows.map((event) => event.session_id)).size;
    const sampledPageViews = filteredContent.filter((event) => event.event_type === "page_view").length;

    return {
        range: options.range,
        grouping: options.grouping,
        window,
        previousWindow,
        pageViews,
        outboundClicks,
        contactSubmissions,
        previousViews,
        previousClicks,
        previousContactSubmissions,
        events: filteredContent,
        sampled,
        sampleLimit: ANALYTICS_SAMPLE_LIMIT,
        uniqueVisitors,
        sessions,
        averagePagesPerSession: sessions ? sampledPageViews / sessions : null,
        previousUniqueVisitors: previousWindow ? previousUniqueVisitors : null,
        previousSessions: previousWindow ? previousSessions : null,
        previousVisitorsSampled: previousWindow ? (previousViews ?? 0) > ANALYTICS_SAMPLE_LIMIT : false,
        pages: rankedPages.map(([path, value]) => ({ path, views: value.views, uniqueVisitors: value.visitors.size })),
        referrers: rankedReferrers.map(([domain, views]) => ({ domain, views })),
        content,
        trend,
        collectionStartedAt: (oldestRows.data?.[0] as { created_at: string } | undefined)?.created_at ?? null,
    };
}
