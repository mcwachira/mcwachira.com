import "server-only";

import { INDEXNOW_ENDPOINT, INDEXNOW_ORIGIN, isIndexNowKey, normalizeIndexNowUrls } from "./indexnow-core";

export type IndexNowResult = { submitted: boolean; validationPending?: boolean; reason?: "disabled" | "invalid-key" | "no-public-urls" | "cache-not-invalidated" | "upstream-failure" };

export async function notifyIndexNow(urlValues: string[]): Promise<IndexNowResult> {
    if (process.env.INDEXNOW_ENABLED !== "true") return { submitted: false, reason: "disabled" };
    const key = process.env.INDEXNOW_KEY;
    if (!isIndexNowKey(key)) return { submitted: false, reason: "invalid-key" };
    const urlList = normalizeIndexNowUrls(urlValues);
    if (!urlList.length) return { submitted: false, reason: "no-public-urls" };

    try {
        const response = await fetch(INDEXNOW_ENDPOINT, {
            method: "POST",
            headers: { "Content-Type": "application/json; charset=utf-8" },
            body: JSON.stringify({
                host: new URL(INDEXNOW_ORIGIN).host,
                key,
                keyLocation: `${INDEXNOW_ORIGIN}/indexnow-key.txt`,
                urlList,
            }),
            cache: "no-store",
            signal: AbortSignal.timeout(5000),
        });
        if (response.status === 200) return { submitted: true };
        if (response.status === 202) return { submitted: true, validationPending: true };
        return { submitted: false, reason: "upstream-failure" };
    } catch {
        return { submitted: false, reason: "upstream-failure" };
    }
}
