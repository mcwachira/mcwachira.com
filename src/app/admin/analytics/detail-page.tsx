import Link from "next/link";
import { loadAnalyticsReport } from "@/lib/analytics-report";
import { parseAnalyticsGrouping, parseAnalyticsRange } from "@/lib/analytics-period";
import type { PublicContentType } from "@/lib/analytics-validation";

export async function AnalyticsContentDetail({
    contentType,
    slug,
    searchParams,
}: {
    contentType: PublicContentType;
    slug: string;
    searchParams: Promise<{ range?: string; group?: string; from?: string; to?: string }>;
}) {
    if (!/^[a-z\d]+(?:-[a-z\d]+)*$/.test(slug)) return <p>Analytics item not found.</p>;
    const params = await searchParams;
    const range = parseAnalyticsRange(params.range);
    const grouping = parseAnalyticsGrouping(params.group, range);
    const report = await loadAnalyticsReport({ range, grouping, customFrom: params.from, customTo: params.to, contentType, contentSlug: slug });
    const record = report.content[0];
    const contentName = contentType === "project" ? "Project" : "Article";
    const targetCounts = report.events.reduce((counts, event) => {
        if (event.event_type === "outbound_click" && event.target_type) counts[event.target_type] += 1;
        return counts;
    }, { github: 0, live: 0, external: 0 });
    const previous = report.previousViews;
    const change = previous === null ? "No all-time comparison" : previous === 0 ? (report.pageViews === 0 ? "0%" : "New") : `${((report.pageViews - previous) / previous * 100).toFixed(1)}% vs previous period`;
    const max = Math.max(1, ...report.trend.map((point) => point.views));

    return <div className="space-y-7">
        <header>
            <Link href="/admin/analytics" className="text-sm underline decoration-muted-foreground underline-offset-4">← Analytics overview</Link>
            <p className="mt-5 font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">{contentName} analytics</p>
            <h1 className="mt-1 break-words text-2xl font-semibold tracking-tight">{slug}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{report.window.label} · stable key {contentType}:{slug}</p>
        </header>

        <form method="get" className="flex flex-wrap items-end gap-3 border p-4">
            <div className="grid gap-1"><label htmlFor="range" className="text-sm font-medium">Date range</label><select id="range" name="range" defaultValue={range} className="rounded-md border bg-background px-3 py-2 text-sm"><option value="today">Today (UTC)</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="90d">Last 90 days</option><option value="year">This year (UTC)</option><option value="all">All time</option><option value="custom">Custom range</option></select></div>
            <div className="grid gap-1"><label htmlFor="group" className="text-sm font-medium">Grouping</label><select id="group" name="group" defaultValue={grouping} className="rounded-md border bg-background px-3 py-2 text-sm"><option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option></select></div>
            <div className="grid gap-1"><label htmlFor="from" className="text-sm font-medium">From (UTC)</label><input id="from" type="date" name="from" defaultValue={params.from} className="rounded-md border bg-background px-3 py-2 text-sm" /></div>
            <div className="grid gap-1"><label htmlFor="to" className="text-sm font-medium">To (UTC)</label><input id="to" type="date" name="to" defaultValue={params.to} className="rounded-md border bg-background px-3 py-2 text-sm" /></div>
            <button type="submit" className="rounded-md border px-3 py-2 text-sm">Apply</button>
        </form>

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label={`${contentName} metrics`}>
            <Metric label="Page views" value={report.pageViews} note={change} />
            <Metric label="Estimated unique visitors" value={report.uniqueVisitors} note={report.sampled ? `Sampled from at most ${report.sampleLimit.toLocaleString()} events` : "Distinct pseudonymous visitor IDs; not people"} />
            <Metric label="GitHub link clicks" value={targetCounts.github} note="Bounded event sample" />
            <Metric label={contentType === "project" ? "Live link clicks" : "Other outbound clicks"} value={contentType === "project" ? targetCounts.live : targetCounts.external} note="Destination URLs are not stored" />
        </section>

        {!record && report.pageViews === 0 && report.outboundClicks === 0 ? <section className="border p-5"><h2 className="font-semibold">No events for this {contentName.toLowerCase()}</h2><p className="mt-2 text-sm text-muted-foreground">No stored events match this content key and date range. Collection began {report.collectionStartedAt ? new Date(report.collectionStartedAt).toLocaleString("en", { dateStyle: "medium", timeZone: "UTC" }) + " UTC" : "has not started"}.</p></section> : <>
            {report.collectionStartedAt && <p className="text-xs text-muted-foreground">Consent-based collection began {new Date(report.collectionStartedAt).toLocaleString("en", { dateStyle: "medium", timeZone: "UTC" })} UTC. No historical data is backfilled.</p>}
            <section className="border p-5"><h2 className="font-semibold">{grouping === "day" ? "Daily" : grouping === "week" ? "Weekly" : "Monthly"} page views and estimated visitors</h2><p className="mt-1 text-sm text-muted-foreground">{report.sampled ? `Trend is based on a bounded sample of at most ${report.sampleLimit.toLocaleString()} matching events.` : "Empty buckets represent no recorded page views."}</p>
                {report.trend.length ? <ol aria-label="Content page views and estimated visitors over time" className="mt-4 grid grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">{report.trend.map((point) => <li key={point.key} className="min-w-0 text-xs"><div className="flex justify-between gap-2"><span>{point.label}</span><span className="font-mono tabular-nums">{point.views} views</span></div><p className="mt-1 text-muted-foreground">{point.uniqueVisitors} estimated visitors</p><div aria-hidden="true" className="mt-1 h-2 bg-muted"><div className="h-full bg-accent" style={{ width: `${point.views / max * 100}%` }} /></div></li>)}</ol> : <p className="mt-4 text-sm text-muted-foreground">No page-view trend is available.</p>}
            </section>
            <section className="border p-5"><h2 className="font-semibold">Outbound activity</h2><p className="mt-2 text-sm text-muted-foreground">{report.outboundClicks.toLocaleString()} exact outbound events in the selected period. The target-type breakdown below reflects the bounded event sample.</p><dl className="mt-4 grid gap-4 sm:grid-cols-3"><Metric label="GitHub" value={targetCounts.github} note="Sampled clicks" /><Metric label="Live application" value={targetCounts.live} note="Sampled clicks" /><Metric label="Other external" value={targetCounts.external} note="Sampled clicks" /></dl></section>
        </>}
    </div>;
}

function Metric({ label, value, note }: { label: string; value: number; note: string }) {
    return <article className="border p-5"><h2 className="text-sm text-muted-foreground">{label}</h2><p className="mt-2 text-3xl font-semibold tabular-nums">{value.toLocaleString()}</p><p className="mt-1 text-xs text-muted-foreground">{note}</p></article>;
}
