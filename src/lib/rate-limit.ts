import "server-only";

// A bounded per-process guard. Multi-instance deployments also need a shared limiter.
const buckets = new Map<string, { count: number; resetAt: number }>();

export function consumeRateLimit(key: string, limit: number, windowMs: number, now = Date.now()) {
    for (const [id, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(id);
    }
    const existing = buckets.get(key);
    if (existing && existing.count >= limit) {
        return { allowed: false, retryAfter: Math.ceil((existing.resetAt - now) / 1000) };
    }
    // Do not clear active limits when the capacity is reached.
    if (!existing && buckets.size >= 5000) return { allowed: false, retryAfter: Math.ceil(windowMs / 1000) };
    buckets.set(key, { count: (existing?.count ?? 0) + 1, resetAt: existing?.resetAt ?? now + windowMs });
    return { allowed: true, retryAfter: 0 };
}
