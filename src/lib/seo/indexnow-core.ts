export const INDEXNOW_ORIGIN = "https://www.mcwachira.com";
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";

const PUBLIC_PATHS = [
    /^\/$/,
    /^\/(?:about|work|writing|contact)$/,
    /^\/(?:work|writing)\/[a-z0-9]+(?:-[a-z0-9]+)*$/,
];

export function isIndexNowKey(value: string | undefined): value is string {
    return Boolean(value && /^[A-Za-z0-9-]{8,128}$/.test(value));
}

export function normalizeIndexNowUrls(values: string[]): string[] {
    const urls = new Set<string>();
    for (const value of values) {
        let url: URL;
        try { url = new URL(value, INDEXNOW_ORIGIN); } catch { continue; }
        if (url.origin !== INDEXNOW_ORIGIN || url.protocol !== "https:" || url.username || url.password || url.search || url.hash) continue;
        if (url.href.length > 2048 || !PUBLIC_PATHS.some((pattern) => pattern.test(url.pathname))) continue;
        urls.add(url.toString());
    }
    return [...urls];
}
