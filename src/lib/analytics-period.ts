export type AnalyticsRange = "today" | "7d" | "30d" | "90d" | "year" | "all" | "custom";
export type AnalyticsGrouping = "day" | "week" | "month";
export type AnalyticsWindow = { since: string | null; until: string; label: string };

const DAY_MS = 24 * 60 * 60 * 1000;

export function parseAnalyticsRange(value: string | undefined): AnalyticsRange {
    return value === "today" || value === "7d" || value === "30d" || value === "90d" || value === "year" || value === "all" || value === "custom" ? value : "30d";
}

export function parseAnalyticsGrouping(value: string | undefined, range: AnalyticsRange): AnalyticsGrouping {
    if (value === "day" || value === "week" || value === "month") return value;
    if (range === "90d") return "week";
    if (range === "year" || range === "all") return "month";
    return "day";
}

function utcDayStart(value: Date) {
    return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

function parseDateInput(value: string | undefined) {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

export function getAnalyticsWindow(range: AnalyticsRange, now = new Date(), customFrom?: string, customTo?: string): AnalyticsWindow {
    const until = now.toISOString();
    if (range === "all") return { since: null, until, label: "All time" };
    if (range === "custom") {
        const from = parseDateInput(customFrom);
        const to = parseDateInput(customTo);
        if (from && to && from <= to && to <= utcDayStart(now) && to.getTime() - from.getTime() <= 366 * DAY_MS) {
            const inclusiveEnd = new Date(to.getTime() + DAY_MS - 1);
            return { since: from.toISOString(), until: inclusiveEnd.toISOString(), label: `${customFrom} to ${customTo} (UTC)` };
        }
        return getAnalyticsWindow("30d", now);
    }
    if (range === "today") {
        return { since: utcDayStart(now).toISOString(), until, label: "Today (UTC)" };
    }
    if (range === "year") {
        const since = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
        return { since: since.toISOString(), until, label: `This year (UTC)` };
    }
    const days = range === "7d" ? 7 : range === "90d" ? 90 : 30;
    return { since: new Date(now.getTime() - days * DAY_MS).toISOString(), until, label: `Last ${days} days` };
}

export function getPreviousAnalyticsWindow(range: AnalyticsRange, current: AnalyticsWindow): AnalyticsWindow | null {
    if (range === "all" || !current.since) return null;
    const start = new Date(current.since);
    const end = new Date(current.until);
    if (range === "year") {
        const year = start.getUTCFullYear() - 1;
        const currentEnd = new Date(current.until);
        const month = currentEnd.getUTCMonth();
        const day = Math.min(currentEnd.getUTCDate(), new Date(Date.UTC(year, month + 1, 0)).getUTCDate());
        return {
            since: new Date(Date.UTC(year, 0, 1)).toISOString(),
            until: new Date(Date.UTC(year, month, day, currentEnd.getUTCHours(), currentEnd.getUTCMinutes(), currentEnd.getUTCSeconds(), currentEnd.getUTCMilliseconds())).toISOString(),
            label: `Year to date through same date in ${year} (UTC)`,
        };
    }
    if (range === "today") {
        return { since: new Date(start.getTime() - DAY_MS).toISOString(), until: new Date(start.getTime() - 1).toISOString(), label: "Previous day (UTC)" };
    }
    const duration = end.getTime() - start.getTime() + 1;
    const previousEnd = new Date(start.getTime() - 1);
    return { since: new Date(previousEnd.getTime() - duration + 1).toISOString(), until: previousEnd.toISOString(), label: "Previous equivalent period" };
}

export function getTrendBucketStart(value: Date, grouping: AnalyticsGrouping) {
    if (grouping === "month") return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), 1));
    if (grouping === "week") {
        const day = utcDayStart(value);
        day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
        return day;
    }
    return utcDayStart(value);
}

export function getNextTrendBucket(value: Date, grouping: AnalyticsGrouping) {
    const next = new Date(value);
    if (grouping === "month") next.setUTCMonth(next.getUTCMonth() + 1);
    else next.setUTCDate(next.getUTCDate() + (grouping === "week" ? 7 : 1));
    return next;
}

export function formatTrendLabel(value: Date, grouping: AnalyticsGrouping) {
    if (grouping === "month") return new Intl.DateTimeFormat("en", { month: "short", year: "2-digit", timeZone: "UTC" }).format(value);
    return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(value);
}
