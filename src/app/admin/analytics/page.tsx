import Link from "next/link";
import {
    parseAnalyticsGrouping,
    parseAnalyticsRange,
} from "@/lib/analytics-period";
import { loadAnalyticsReport } from "@/lib/analytics-report";

type SearchParams = Promise<{ range?: string; group?: string; from?: string; to?: string }>;

export default async function AdminAnalyticsPage({ searchParams }: { searchParams: SearchParams }) {
    const params = await searchParams;
    const range = parseAnalyticsRange(params.range);
    const grouping = parseAnalyticsGrouping(params.group, range);
    const report = await loadAnalyticsReport({ range, grouping, customFrom: params.from, customTo: params.to });
    const projects = report.content.filter((entry) => entry.contentType === "project").slice(0, 8);
    const articles = report.content.filter((entry) => entry.contentType === "article").slice(0, 8);
    const targetCounts = report.events.reduce((counts, event) => {
        if (event.event_type === "outbound_click" && event.target_type) counts[event.target_type] += 1;
        return counts;
    }, { github: 0, live: 0, external: 0 });

    return (
        <div className="space-y-7">
            <header>
                <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
                <p className="mt-1 text-sm text-muted-foreground">Consent-based first-party events · {report.window.label}. Visitor and session totals are estimates from pseudonymous IDs.</p>
            </header>

            <form method="get" className="flex flex-wrap items-end gap-3 border p-4">
                <div className="grid gap-1">
                    <label htmlFor="analytics-range" className="text-sm font-medium">Date range</label>
                    <select id="analytics-range" name="range" defaultValue={range} className="rounded-md border bg-background px-3 py-2 text-sm">
                        <option value="today">Today (UTC)</option>
                        <option value="7d">Last 7 days</option>
                        <option value="30d">Last 30 days</option>
                        <option value="90d">Last 90 days</option>
                        <option value="year">This year (UTC)</option>
                        <option value="all">All time</option>
                        <option value="custom">Custom range</option>
                    </select>
                </div>
                <div className="grid gap-1">
                    <label htmlFor="analytics-group" className="text-sm font-medium">Trend grouping</label>
                    <select id="analytics-group" name="group" defaultValue={grouping} className="rounded-md border bg-background px-3 py-2 text-sm">
                        <option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option>
                    </select>
                </div>
                <div className="grid gap-1">
                    <label htmlFor="analytics-from" className="text-sm font-medium">From (UTC)</label>
                    <input id="analytics-from" type="date" name="from" defaultValue={params.from} className="rounded-md border bg-background px-3 py-2 text-sm" />
                </div>
                <div className="grid gap-1">
                    <label htmlFor="analytics-to" className="text-sm font-medium">To (UTC)</label>
                    <input id="analytics-to" type="date" name="to" defaultValue={params.to} className="rounded-md border bg-background px-3 py-2 text-sm" />
                </div>
                <button type="submit" className="rounded-md border px-3 py-2 text-sm">Apply</button>
            </form>

            {report.collectionStartedAt ? (
                <p className="text-xs text-muted-foreground">Consent-based collection began {new Date(report.collectionStartedAt).toLocaleString("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC. No events were backfilled. {report.sampled ? `Rankings and trends use a bounded sample of the latest ${report.sampleLimit.toLocaleString()} matching events.` : "The current event set fits within the report sample limit."}</p>
            ) : (
                <section className="border p-5"><h2 className="font-semibold">Analytics collection has not started</h2><p className="mt-2 text-sm text-muted-foreground">Events appear after consent, the analytics migration and server-only ingestion configuration are active. No historical data is generated.</p></section>
            )}

            <section aria-label="Website metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Metric label="Page views" value={report.pageViews} note={comparison(report.pageViews, report.previousViews, report.previousWindow?.label)} />
                <Metric label="Estimated unique visitors" value={report.uniqueVisitors} note={report.sampled ? `Distinct IDs in at most ${report.sampleLimit.toLocaleString()} events; not people` : "Distinct pseudonymous IDs; not people"} />
                <Metric label="Estimated sessions" value={report.sessions} note={report.sampled ? `Distinct session IDs in at most ${report.sampleLimit.toLocaleString()} events` : "Browser-tab session IDs"} />
                <Metric label="Outbound link clicks" value={report.outboundClicks} note={comparison(report.outboundClicks, report.previousClicks, report.previousWindow?.label)} />
                <Metric label="Successful contact submissions" value={report.contactSubmissions} note={comparison(report.contactSubmissions, report.previousContactSubmissions, report.previousWindow?.label)} />
            </section>

            <section aria-label="Session depth metrics" className="grid gap-4 sm:grid-cols-2">
                <Metric label="Average pages per session" value={report.averagePagesPerSession ?? 0} note={report.sampled ? "Estimate from the bounded page-view sample" : "Recorded page views divided by pseudonymous sessions"} />
                <Metric
                    label="Visitor change vs previous period"
                    value={visitorChange(report.uniqueVisitors, report.previousUniqueVisitors)}
                    note={`${visitorComparisonNote(report.uniqueVisitors, report.previousUniqueVisitors, report.previousWindow?.label)}${report.previousVisitorsSampled ? " · previous period sampled" : ""}`}
                />
            </section>

            {report.pageViews + report.outboundClicks + report.contactSubmissions === 0 ? (
                <section className="border p-5"><h2 className="font-semibold">No events in this date range</h2><p className="mt-2 text-sm text-muted-foreground">Try a wider range. The collection start date above reflects the earliest stored event, when available.</p></section>
            ) : (
                <>
                    <section className="border p-5">
                        <div className="flex flex-wrap items-baseline justify-between gap-3">
                            <div><h2 className="font-semibold">Page views and estimated visitors</h2><p className="mt-1 text-sm text-muted-foreground">{groupingLabel(grouping)} totals for {report.window.label}.</p></div>
                            {report.previousWindow && <p className="text-xs text-muted-foreground">Comparison: {report.previousWindow.label}</p>}
                        </div>
                        <TrendChart points={report.trend} sampled={report.sampled} />
                    </section>

                    <div className="grid gap-6 lg:grid-cols-2">
                        <RankedList title="Most visited pages" rows={report.pages.map((page) => ({ label: page.path, value: page.views, href: page.path }))} empty="No page views were collected in this range." />
                        <RankedList title="Referring domains" rows={report.referrers.map((item) => ({ label: item.domain, value: item.views }))} empty="No external referring domains were collected." />
                    </div>
                    <div className="grid gap-6 lg:grid-cols-2">
                        <ContentList title="Project performance" rows={projects.map((item) => ({ ...item, href: `/admin/analytics/projects/${item.slug}?range=${range}&group=${grouping}` }))} empty="No project page views were collected in this range." />
                        <ContentList title="Article performance" rows={articles.map((item) => ({ ...item, href: `/admin/analytics/articles/${item.slug}?range=${range}&group=${grouping}` }))} empty="No article page views were collected in this range." />
                    </div>
                    <section className="border p-5">
                        <h2 className="font-semibold">Outbound link activity</h2>
                        <p className="mt-1 text-sm text-muted-foreground">Click events are recorded only after analytics consent. Destination URLs are not stored.</p>
                        <dl className="mt-4 grid gap-4 sm:grid-cols-3">
                            <Metric label="GitHub links" value={targetCounts.github} note="Bounded event sample" />
                            <Metric label="Live project links" value={targetCounts.live} note="Bounded event sample" />
                            <Metric label="Other external links" value={targetCounts.external} note="Bounded event sample" />
                        </dl>
                    </section>
                </>
            )}
        </div>
    );
}

function comparison(current: number, previous: number | null, label?: string) {
    if (previous === null) return "No equivalent comparison for all time";
    const delta = current - previous;
    const change = previous === 0 ? (current === 0 ? "0%" : "New") : `${delta > 0 ? "+" : ""}${((delta / previous) * 100).toFixed(1)}%`;
    return `${change} vs ${label ?? "previous period"} (${previous.toLocaleString()})`;
}

function visitorChange(current: number, previous: number | null) {
    if (previous === null) return "—";
    if (previous === 0) return current === 0 ? "0%" : "New";
    const delta = current - previous;
    return `${delta > 0 ? "+" : ""}${((delta / previous) * 100).toFixed(1)}%`;
}

function visitorComparisonNote(current: number, previous: number | null, label?: string) {
    if (previous === null) return "No equivalent comparison for all time";
    return `${current.toLocaleString()} now vs ${previous.toLocaleString()} in ${label ?? "the previous period"}`;
}

function groupingLabel(grouping: "day" | "week" | "month") {
    return grouping === "day" ? "Daily" : grouping === "week" ? "Weekly" : "Monthly";
}

function Metric({ label, value, note }: { label: string; value: number | string; note: string }) {
    return <article className="border p-5"><h2 className="text-sm text-muted-foreground">{label}</h2><p className="mt-2 text-3xl font-semibold tabular-nums">{typeof value === "number" ? value.toLocaleString() : value}</p><p className="mt-1 text-xs text-muted-foreground">{note}</p></article>;
}

function TrendChart({ points, sampled }: { points: { key: string; label: string; views: number; uniqueVisitors: number }[]; sampled: boolean }) {
    if (!points.length) return <p className="mt-4 text-sm text-muted-foreground">No page-view trend is available for this range.</p>;
    const maximum = Math.max(1, ...points.map((point) => point.views));
    return <>
        <p className="mt-3 text-xs text-muted-foreground">{sampled ? "Bars show page views from the bounded latest-event sample." : "Bars show recorded page views; empty buckets represent no recorded events."}</p>
        <ol aria-label="Page views and estimated visitors grouped by time" className="mt-4 grid grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
            {points.map((point) => <li key={point.key} className="min-w-0 text-xs"><div className="flex justify-between gap-2"><span>{point.label}</span><span className="font-mono tabular-nums">{point.views} views</span></div><p className="mt-1 text-muted-foreground">{point.uniqueVisitors} estimated visitors</p><div aria-hidden="true" className="mt-1 h-2 bg-muted"><div className="h-full bg-accent" style={{ width: `${(point.views / maximum) * 100}%` }} /></div></li>)}
        </ol>
    </>;
}

function RankedList({ title, rows, empty }: { title: string; rows: { label: string; value: number; href?: string }[]; empty: string }) {
    return <section className="border p-5"><h2 className="font-semibold">{title}</h2>{rows.length ? <ol className="mt-4 divide-y">{rows.map((row) => <li key={row.label} className="flex justify-between gap-4 py-2 text-sm"><span className="min-w-0 break-all">{row.href ? <Link className="underline decoration-muted-foreground underline-offset-4" href={row.href}>{row.label}</Link> : row.label}</span><span className="font-mono tabular-nums">{row.value.toLocaleString()}</span></li>)}</ol> : <p className="mt-3 text-sm text-muted-foreground">{empty}</p>}</section>;
}

function ContentList({ title, rows, empty }: { title: string; rows: ({ contentType: "project" | "article"; slug: string; views: number; uniqueVisitors: number; outboundClicks: number; githubClicks: number; liveClicks: number; lastVisit: string | null; href: string })[]; empty: string }) {
    return <section className="border p-5"><h2 className="font-semibold">{title}</h2>{rows.length ? <ol className="mt-4 divide-y">{rows.map((row) => <li key={row.slug} className="py-3 text-sm"><div className="flex justify-between gap-4"><Link className="break-all underline decoration-muted-foreground underline-offset-4" href={row.href}>{row.slug}</Link><span className="font-mono tabular-nums">{row.views.toLocaleString()} views</span></div><p className="mt-1 text-xs text-muted-foreground">{row.uniqueVisitors} estimated visitors · {row.githubClicks} GitHub clicks · {row.liveClicks} live clicks · {row.outboundClicks} total outbound</p>{row.lastVisit && <p className="mt-1 text-xs text-muted-foreground">Last page view {new Date(row.lastVisit).toLocaleString("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC</p>}</li>)}</ol> : <p className="mt-3 text-sm text-muted-foreground">{empty}</p>}</section>;
}
