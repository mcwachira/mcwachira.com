import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loader } from "./test-loader.mjs";

const { getAnalyticsTargetType, getContentIdentity, isValidAnalyticsEvent, isValidPageView } = loader()("src/lib/analytics-validation.ts");
const { getAnalyticsWindow, getPreviousAnalyticsWindow, getTrendBucketStart, parseAnalyticsGrouping, parseAnalyticsRange } = loader()("src/lib/analytics-period.ts");
const { aggregateContentAnalytics, buildTrendSeries } = loader({ "@/integrations/supabase/admin": { getAdminClient: async () => ({}) } })("src/lib/analytics-report.ts");
const base = {
    eventId: "99999999-9999-4999-a999-999999999999",
    eventType: "page_view",
    visitorId: "11111111-1111-4111-a111-111111111111",
    sessionId: "22222222-2222-4222-a222-222222222222",
    path: "/work/example",
    referrerDomain: "search.example",
};

test("analytics accepts bounded public paths and coarse external domains", () => {
    assert.equal(isValidPageView(base), true);
    assert.equal(isValidPageView({ ...base, path: "/" }), true);
    assert.equal(isValidPageView({ ...base, referrerDomain: null }), true);
});

test("analytics validates outbound click categories and stable public content keys", () => {
    const click = { ...base, eventType: "outbound_click", referrerDomain: null, targetType: "github", contentType: "project", contentSlug: "zoho-armco-dashboard" };
    assert.equal(isValidAnalyticsEvent(click), true);
    assert.equal(isValidAnalyticsEvent({ ...click, targetType: "http://private.example/endpoint" }), false);
    assert.equal(isValidAnalyticsEvent({ ...click, contentType: "project", contentSlug: "../secret" }), false);
    assert.equal(isValidAnalyticsEvent({ ...click, contentType: "project", contentSlug: undefined }), false);
    assert.equal(isValidAnalyticsEvent({ ...base, targetType: "github" }), false);
    assert.equal(isValidAnalyticsEvent({ ...base, unexpected: "payload" }), false);
    assert.deepEqual(getContentIdentity("/writing/a-careful-article"), { contentType: "article", contentSlug: "a-careful-article" });
    assert.equal(getContentIdentity("/work/not-a-detail?draft=true"), null);
    assert.equal(getAnalyticsTargetType("zoho-armco-dashboard.vercel.app", "live"), "live");
    assert.equal(getAnalyticsTargetType("zoho-armco-dashboard.vercel.app", null), "external");
    assert.equal(getAnalyticsTargetType("docs.example.com", null), "external");
    assert.equal(getAnalyticsTargetType("github.com", null), "github");
});

test("analytics accepts only a consented contact-submit event on the contact route", () => {
    const submission = { ...base, eventType: "contact_submit", path: "/contact", referrerDomain: null };
    assert.equal(isValidAnalyticsEvent(submission), true);
    assert.equal(isValidAnalyticsEvent({ ...submission, path: "/admin" }), false);
    assert.equal(isValidAnalyticsEvent({ ...submission, referrerDomain: "search.example" }), false);
    assert.equal(isValidAnalyticsEvent({ ...submission, targetType: "external" }), false);
});

test("analytics rejects private paths, query strings, malformed IDs and referrer URLs", () => {
    for (const path of ["//evil.example/path", "/admin", "/auth/callback", "/api/analytics", "/writing/../secret", "/work?a=b", "/work#top"]) {
        assert.equal(isValidPageView({ ...base, path }), false, path);
    }
    assert.equal(isValidPageView({ ...base, visitorId: "not-a-uuid" }), false);
    assert.equal(isValidPageView({ ...base, referrerDomain: "https://search.example/path" }), false);
    assert.equal(isValidPageView({ ...base, referrerDomain: "localhost:3000" }), false);
    assert.equal(isValidPageView({ ...base, path: `/${"x".repeat(500)}` }), false);
});

test("analytics range windows are bounded, UTC-labelled and fall back safely", () => {
    const now = new Date("2026-12-27T12:00:00.000Z");
    assert.equal(parseAnalyticsRange("invalid"), "30d");
    assert.equal(getAnalyticsWindow("today", now).since, "2026-12-27T00:00:00.000Z");
    assert.equal(getAnalyticsWindow("year", now).since, "2026-01-01T00:00:00.000Z");
    assert.equal(getAnalyticsWindow("7d", now).since, "2026-12-20T12:00:00.000Z");
    assert.equal(getAnalyticsWindow("all", now).since, null);
    const custom = getAnalyticsWindow("custom", now, "2026-12-01", "2026-12-10");
    assert.equal(custom.since, "2026-12-01T00:00:00.000Z");
    assert.equal(custom.until, "2026-12-10T23:59:59.999Z");
    assert.equal(parseAnalyticsGrouping(undefined, "90d"), "week");
    assert.equal(getPreviousAnalyticsWindow("today", getAnalyticsWindow("today", now)).since, "2026-12-26T00:00:00.000Z");
    assert.equal(getPreviousAnalyticsWindow("year", getAnalyticsWindow("year", now)).until, "2025-12-27T12:00:00.000Z");
    assert.equal(getTrendBucketStart(new Date("2026-12-27T12:00:00.000Z"), "week").toISOString(), "2026-12-21T00:00:00.000Z");
});

test("analytics reports derive stable content visitors, outbound categories and actual trend buckets", () => {
    const events = [
        { id: "1", event_type: "page_view", path: "/work/zoho-armco-dashboard", visitor_id: base.visitorId, session_id: base.sessionId, referrer_domain: null, content_type: "project", content_slug: "zoho-armco-dashboard", target_type: null, created_at: "2026-12-25T11:00:00.000Z" },
        { id: "2", event_type: "page_view", path: "/work/zoho-armco-dashboard", visitor_id: base.visitorId, session_id: base.sessionId, referrer_domain: null, content_type: "project", content_slug: "zoho-armco-dashboard", target_type: null, created_at: "2026-12-26T11:00:00.000Z" },
        { id: "3", event_type: "outbound_click", path: "/work/zoho-armco-dashboard", visitor_id: base.visitorId, session_id: base.sessionId, referrer_domain: null, content_type: "project", content_slug: "zoho-armco-dashboard", target_type: "github", created_at: "2026-12-26T11:10:00.000Z" },
    ];
    const [record] = aggregateContentAnalytics(events, "project");
    assert.equal(record.slug, "zoho-armco-dashboard");
    assert.equal(record.views, 2);
    assert.equal(record.uniqueVisitors, 1);
    assert.equal(record.githubClicks, 1);
    const trend = buildTrendSeries(events, { since: "2026-12-25T00:00:00.000Z", until: "2026-12-27T23:59:59.999Z", label: "test" }, "day");
    assert.deepEqual(trend.map((item) => item.views), [1, 1, 0]);
    assert.deepEqual(trend.map((item) => item.uniqueVisitors), [1, 1, 0]);
});

test("analytics migration prevents public direct inserts and keeps reads admin-only", () => {
    const sql = readFileSync("supabase/migrations/202612270002_analytics_events.sql", "utf8");
    assert.match(sql, /revoke all on table public\.analytics_events from public, anon, authenticated/i);
    assert.match(sql, /grant insert on table public\.analytics_events to service_role/i);
    assert.match(sql, /grant select on table public\.analytics_events to authenticated/i);
    assert.match(sql, /create policy analytics_events_admin_read[\s\S]*using \(public\.has_role\(auth\.uid\(\), 'admin'::public\.app_role\)\)/i);
    assert.doesNotMatch(sql, /grant insert[^;]*\b(?:anon|authenticated)\b/i);
    assert.doesNotMatch(sql, /create policy[^;]*for insert[^;]*\b(?:anon|authenticated)\b/i);
    assert.match(sql, /event_type in \('page_view', 'outbound_click', 'contact_submit'\)/i);
    assert.match(sql, /content_type, content_slug, created_at/i);
    assert.match(sql, /target_type in \('github', 'live', 'external'\)/i);
    assert.match(sql, /where content_type is not null/i);
});

test("privileged Supabase client requires a modern server-only secret key and strips all Authorization headers", async () => {
    const prior = {
        secretKey: process.env.SUPABASE_SECRET_KEY,
        supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    };
    const previousFetch = globalThis.fetch;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.example.test";
    process.env.SUPABASE_SECRET_KEY = "sb_secret_fixture-never-real";
    let constructed;
    let outgoingHeaders;
    globalThis.fetch = async (_input, init) => {
        outgoingHeaders = new Headers(init?.headers);
        return new Response(null, { status: 204 });
    };
    const api = loader({
        "server-only": {},
        "@supabase/supabase-js": { createClient: (url, key, options) => {
            constructed = { url, key, options };
            return { marker: "privileged-client" };
        } },
    })("src/integrations/supabase/privileged.ts");
    try {
        assert.equal(api.createPrivilegedClient().marker, "privileged-client");
        assert.deepEqual([constructed.url, constructed.key], ["https://supabase.example.test", "sb_secret_fixture-never-real"]);
        assert.deepEqual(constructed.options.auth, { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false });
        await constructed.options.global.fetch("https://supabase.example.test/rest/v1/projects", {
            headers: { Authorization: "Bearer user-session-fixture", Cookie: "sb-access-token=user-session-fixture", "x-request-id": "fixture" },
        });
        assert.equal(outgoingHeaders.get("Authorization"), null);
        assert.equal(outgoingHeaders.get("Cookie"), null);
        assert.equal(outgoingHeaders.get("apikey"), "sb_secret_fixture-never-real");
        assert.equal(outgoingHeaders.get("x-request-id"), "fixture");
    } finally {
        globalThis.fetch = previousFetch;
        if (prior.secretKey === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = prior.secretKey;
        if (prior.supabaseUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = prior.supabaseUrl;
    }
});

test("privileged Supabase client rejects a legacy JWT service key", () => {
    const prior = {
        secretKey: process.env.SUPABASE_SECRET_KEY,
        supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    };
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.example.test";
    process.env.SUPABASE_SECRET_KEY = "eyJhbGciOiJIUzI1NiJ9.fixture.legacy";
    const api = loader({
        "server-only": {},
        "@supabase/supabase-js": { createClient: () => { throw new Error("must validate before SDK construction"); } },
    })("src/integrations/supabase/privileged.ts");
    try {
        assert.throws(api.createPrivilegedClient, /must be a modern Supabase secret API key/);
    } finally {
        if (prior.secretKey === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = prior.secretKey;
        if (prior.supabaseUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = prior.supabaseUrl;
    }
});

test("publishable Supabase fetch removes only the opaque key bearer and preserves user sessions", async () => {
    const priorKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const priorUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const previousFetch = globalThis.fetch;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.example.test";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_fixture-never-real";
    const sent = [];
    globalThis.fetch = async (_input, init) => {
        sent.push(new Headers(init?.headers));
        return new Response(null, { status: 204 });
    };
    let clientOptions;
    loader({ "@supabase/ssr": { createBrowserClient: (_url, _key, options) => { clientOptions = options; return {}; } } })("src/integrations/supabase/client.ts");
    try {
        await clientOptions.global.fetch("https://supabase.example.test/rest/v1/projects", {
            headers: { Authorization: "Bearer sb_publishable_fixture-never-real" },
        });
        assert.equal(sent[0].get("Authorization"), null);
        assert.equal(sent[0].get("apikey"), "sb_publishable_fixture-never-real");
        await clientOptions.global.fetch("https://supabase.example.test/rest/v1/projects", {
            headers: { Authorization: "Bearer authenticated-user-session" },
        });
        assert.equal(sent[1].get("Authorization"), "Bearer authenticated-user-session");
        assert.equal(sent[1].get("apikey"), "sb_publishable_fixture-never-real");
    } finally {
        globalThis.fetch = previousFetch;
        if (priorKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY; else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = priorKey;
        if (priorUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = priorUrl;
    }
});

test("Supabase secret configuration is confined to server modules and is never NEXT_PUBLIC", () => {
    const clientFiles = [
        "src/integrations/supabase/client.ts",
        "src/integrations/supabase/server.ts",
        "src/proxy.ts",
    ];
    for (const path of clientFiles) {
        assert.doesNotMatch(readFileSync(path, "utf8"), /SUPABASE_SECRET_KEY/);
        assert.doesNotMatch(readFileSync(path, "utf8"), /sb_secret_/);
    }
    const privileged = readFileSync("src/integrations/supabase/privileged.ts", "utf8");
    assert.match(privileged, /import ["']server-only["']/);
    assert.doesNotMatch(privileged, /NEXT_PUBLIC_SUPABASE_SECRET_KEY/);
    const example = readFileSync(".env.example", "utf8");
    assert.match(example, /^SUPABASE_SECRET_KEY=sb_secret_/m);
    assert.doesNotMatch(example, /^NEXT_PUBLIC_.*SECRET_KEY=/m);
});

test("analytics endpoint requires consent and a server-only secret key before insertion", async () => {
    const prior = {
        nodeEnv: process.env.NODE_ENV,
        secretKey: process.env.SUPABASE_SECRET_KEY,
        supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    };
    process.env.NODE_ENV = "production";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.example.test";
    delete process.env.SUPABASE_SECRET_KEY;
    let privilegedClientCalls = 0;
    const supabaseServer = { auth: { getUser: async () => ({ data: { user: null }, error: null }) } };
    const api = loader({
        "@/integrations/supabase/server": { createClient: async () => supabaseServer },
        "@/integrations/supabase/privileged": { createPrivilegedClient: () => { privilegedClientCalls += 1; throw new Error("must fail closed without the secret key"); } },
        "@/lib/rate-limit": { consumeRateLimit: () => ({ allowed: true }) },
    })("src/app/api/analytics/route.ts");
    const request = (cookie) => new Request("https://portfolio.example.test/api/analytics", {
        method: "POST",
        headers: { origin: "https://portfolio.example.test", "content-type": "application/json", ...(cookie ? { cookie } : {}) },
        body: JSON.stringify(base),
    });
    try {
        const noConsent = await api.POST(request(""));
        assert.equal(noConsent.status, 204);
        const noServerKey = await api.POST(request("portfolio-analytics-consent=accepted"));
        assert.equal(noServerKey.status, 204);
        assert.equal(privilegedClientCalls, 0);
    } finally {
        if (prior.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = prior.nodeEnv;
        if (prior.secretKey === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = prior.secretKey;
        if (prior.supabaseUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = prior.supabaseUrl;
    }
});

test("analytics endpoint writes through its server-only secret client after consent and validation", async () => {
    const prior = {
        nodeEnv: process.env.NODE_ENV,
        secretKey: process.env.SUPABASE_SECRET_KEY,
        supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    };
    process.env.NODE_ENV = "production";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.example.test";
    process.env.SUPABASE_SECRET_KEY = "sb_secret_fixture-never-real";
    const inserted = [];
    let privilegedClientCalls = 0;
    const serverClient = { auth: { getUser: async () => ({ data: { user: null }, error: null }) } };
    const api = loader({
        "@/integrations/supabase/server": { createClient: async () => serverClient },
        "@/integrations/supabase/privileged": { createPrivilegedClient: () => {
            privilegedClientCalls += 1;
            return { from: (table) => ({ insert: async (row) => { inserted.push({ table, row }); return { error: null }; } }) };
        } },
        "@/lib/rate-limit": { consumeRateLimit: () => ({ allowed: true }) },
    })("src/app/api/analytics/route.ts");
    try {
        const response = await api.POST(new Request("https://portfolio.example.test/api/analytics", {
            method: "POST",
            headers: { origin: "https://portfolio.example.test", cookie: "portfolio-analytics-consent=accepted", "content-type": "application/json" },
            body: JSON.stringify(base),
        }));
        assert.equal(response.status, 204);
        assert.deepEqual(inserted, [{ table: "analytics_events", row: {
            id: base.eventId, visitor_id: base.visitorId, session_id: base.sessionId, path: base.path, referrer_domain: base.referrerDomain,
            event_type: "page_view", content_type: "project", content_slug: "example", target_type: null,
        } }]);
        assert.equal(privilegedClientCalls, 1);
    } finally {
        if (prior.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = prior.nodeEnv;
        if (prior.secretKey === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = prior.secretKey;
        if (prior.supabaseUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = prior.supabaseUrl;
    }
});

test("analytics endpoint stores outbound categories with stable card attribution and no target URL", async () => {
    const prior = { nodeEnv: process.env.NODE_ENV, secretKey: process.env.SUPABASE_SECRET_KEY, supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL };
    process.env.NODE_ENV = "production";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.example.test";
    process.env.SUPABASE_SECRET_KEY = "sb_secret_fixture-never-real";
    const inserted = [];
    const api = loader({
        "@/integrations/supabase/server": { createClient: async () => ({ auth: { getUser: async () => ({ data: { user: null }, error: null }) } }) },
        "@/integrations/supabase/privileged": { createPrivilegedClient: () => ({ from: () => ({ insert: async (row) => { inserted.push(row); return { error: null }; } }) }) },
        "@/lib/rate-limit": { consumeRateLimit: () => ({ allowed: true }) },
    })("src/app/api/analytics/route.ts");
    const click = { ...base, eventId: "88888888-8888-4888-a888-888888888888", eventType: "outbound_click", path: "/", referrerDomain: null, targetType: "live", contentType: "project", contentSlug: "zoho-armco-dashboard" };
    try {
        const response = await api.POST(new Request("https://portfolio.example.test/api/analytics", {
            method: "POST",
            headers: { origin: "https://portfolio.example.test", cookie: "portfolio-analytics-consent=accepted", "content-type": "application/json" },
            body: JSON.stringify(click),
        }));
        assert.equal(response.status, 204);
        assert.deepEqual(inserted, [{
            id: click.eventId, visitor_id: click.visitorId, session_id: click.sessionId, path: "/", referrer_domain: null,
            event_type: "outbound_click", content_type: "project", content_slug: "zoho-armco-dashboard", target_type: "live",
        }]);
    } finally {
        if (prior.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = prior.nodeEnv;
        if (prior.secretKey === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = prior.secretKey;
        if (prior.supabaseUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = prior.supabaseUrl;
    }
});

test("analytics excludes administrator and crawler requests before server-role insertion", async () => {
    const prior = {
        nodeEnv: process.env.NODE_ENV,
        secretKey: process.env.SUPABASE_SECRET_KEY,
        supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    };
    process.env.NODE_ENV = "production";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.example.test";
    process.env.SUPABASE_SECRET_KEY = "sb_secret_fixture-never-real";
    let serverRoleCalls = 0;
    let privilegedClientCalls = 0;
    const serverClient = {
        auth: { getUser: async () => ({ data: { user: { id: "admin-fixture" } }, error: null }) },
        rpc: async () => { serverRoleCalls += 1; return { data: true, error: null }; },
    };
    const api = loader({
        "@/integrations/supabase/server": { createClient: async () => serverClient },
        "@/integrations/supabase/privileged": { createPrivilegedClient: () => { privilegedClientCalls += 1; return { from: () => ({ insert: async () => ({ error: null }) }) }; } },
        "@/lib/rate-limit": { consumeRateLimit: () => ({ allowed: true }) },
    })("src/app/api/analytics/route.ts");
    const request = (userAgent = "Mozilla/5.0") => new Request("https://portfolio.example.test/api/analytics", {
        method: "POST",
        headers: { origin: "https://portfolio.example.test", cookie: "portfolio-analytics-consent=accepted", "content-type": "application/json", "user-agent": userAgent },
        body: JSON.stringify(base),
    });
    try {
        assert.equal((await api.POST(request())).status, 204);
        assert.equal(serverRoleCalls, 1);
        assert.equal(privilegedClientCalls, 0);
        assert.equal((await api.POST(request("Googlebot/2.1"))).status, 204);
        assert.equal(serverRoleCalls, 1);
        assert.equal(privilegedClientCalls, 0);
    } finally {
        if (prior.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = prior.nodeEnv;
        if (prior.secretKey === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = prior.secretKey;
        if (prior.supabaseUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = prior.supabaseUrl;
    }
});
