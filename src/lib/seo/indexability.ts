export function hasIndexableProjectSummary(title: unknown, summary: unknown): boolean {
    return typeof title === "string" && title.trim().length > 0
        && typeof summary === "string" && summary.trim().length > 0;
}
