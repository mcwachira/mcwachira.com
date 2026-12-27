import { test } from "node:test";
import assert from "node:assert/strict";
import { loader } from "./test-loader.mjs";

function webhookFixture({ reject = false, event = { type: "email.delivered", data: { email_id: "email_fixture_1" } }, notification = null, reply = null, contact = null, inbound = null } = {}) {
    const oldEnv = Object.fromEntries(["RESEND_API_KEY", "RESEND_WEBHOOK_SECRET", "SUPABASE_SECRET_KEY"].map((key) => [key, process.env[key]]));
    process.env.RESEND_API_KEY = "fixture-api-key";
    process.env.RESEND_WEBHOOK_SECRET = "fixture-webhook-secret";
    process.env.SUPABASE_SECRET_KEY = "sb_secret_fixture-never-real";
    const receipts = [];
    const calls = [];
    const makeQuery = (table) => {
        const query = { filters: [], operation: "select", values: null };
        query.select = () => query;
        query.eq = (column, value) => { query.filters.push([column, value]); return query; };
        query.update = (values) => { query.operation = "update"; query.values = values; return query; };
        query.upsert = (values, options) => { query.operation = "upsert"; query.values = values; query.options = options; return query; };
        query.maybeSingle = async () => {
            calls.push({ table, operation: "maybeSingle", filters: query.filters });
            if (table === "contact_messages") {
                if (notification && query.filters.some(([column]) => column === "notification_provider_id")) return { data: notification, error: null };
                if (contact && query.filters.some(([column]) => column === "id" && column !== "notification_provider_id")) return { data: contact, error: null };
            }
            if (table === "contact_message_replies" && reply) return { data: reply, error: null };
            return { data: null, error: null };
        };
        query.execute = async () => {
            calls.push({ table, operation: query.operation, values: query.values, options: query.options, filters: query.filters });
            if (table === "resend_webhook_events") receipts.push(query.values);
            return { data: null, error: null };
        };
        query.then = (resolve, rejectPromise) => query.execute().then(resolve, rejectPromise);
        return query;
    };
    const api = loader({
        "@/integrations/supabase/privileged": { createPrivilegedClient: () => ({ from: makeQuery }) },
        resend: { Resend: class { webhooks = { verify: ({ payload, headers, webhookSecret }) => {
            assert.equal(payload, '{"raw":true}');
            assert.equal(headers.id, "evt_fixture_1");
            assert.equal(webhookSecret, "fixture-webhook-secret");
            if (reject) throw new Error("invalid signature");
            return event;
        } }; emails = { receiving: { get: async () => ({ data: inbound, error: null }) } }; } },
    })("src/app/api/webhooks/resend/route.ts");
    return { api, receipts, calls, restore: () => { for (const [key, value] of Object.entries(oldEnv)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } } };
}

test("Resend webhook rejects an invalid signature before database access", async () => {
    const fixture = webhookFixture({ reject: true });
    try {
        const response = await fixture.api.POST(new Request("https://example.test/api/webhooks/resend", {
            method: "POST", body: '{"raw":true}', headers: { "content-type": "application/json", "svix-id": "evt_fixture_1", "svix-timestamp": "1", "svix-signature": "bad" },
        }));
        assert.equal(response.status, 400);
        assert.equal(fixture.calls.length, 0);
    } finally { fixture.restore(); }
});

test("verified delivery webhook updates persisted notification and reply states", async () => {
    const fixture = webhookFixture({
        event: { type: "email.delivered", data: { email_id: "email_fixture_1", message_id: "<outgoing@example.test>" } },
        notification: { id: "message_fixture_1", notification_status: "accepted" },
        reply: { id: "reply_fixture_1", status: "accepted" },
    });
    try {
        const response = await fixture.api.POST(new Request("https://example.test/api/webhooks/resend", {
            method: "POST", body: '{"raw":true}', headers: { "content-type": "application/json", "svix-id": "evt_fixture_1", "svix-timestamp": "1", "svix-signature": "valid-fixture" },
        }));
        assert.equal(response.status, 204);
        assert.ok(fixture.calls.some((call) => call.table === "contact_messages" && call.operation === "update" && call.values.notification_status === "delivered"));
        assert.ok(fixture.calls.some((call) => call.table === "contact_message_replies" && call.operation === "update" && call.values.status === "delivered" && call.values.provider_message_header_id === "<outgoing@example.test>"));
        assert.ok(fixture.receipts.some((receipt) => receipt.svix_id === "evt_fixture_1"));
    } finally { fixture.restore(); }
});

test("delivery-delayed webhook records a nonterminal delayed state", async () => {
    const fixture = webhookFixture({
        event: { type: "email.delivery_delayed", data: { email_id: "email_fixture_1" } },
        notification: { id: "message_fixture_1", notification_status: "accepted" },
    });
    try {
        const response = await fixture.api.POST(new Request("https://example.test/api/webhooks/resend", {
            method: "POST", body: '{"raw":true}', headers: { "content-type": "application/json", "svix-id": "evt_fixture_1", "svix-timestamp": "1", "svix-signature": "valid-fixture" },
        }));
        assert.equal(response.status, 204);
        assert.ok(fixture.calls.some((call) => call.table === "contact_messages" && call.operation === "update" && call.values.notification_status === "delayed" && call.values.notification_failure_code === null));
    } finally { fixture.restore(); }
});

test("inbound reply is attached only to the matching outbound thread and original sender", async () => {
    const fixture = webhookFixture({
        event: { type: "email.received", data: { email_id: "email_inbound_1" } },
        reply: { id: "reply_fixture_1", contact_message_id: "message_fixture_1" },
        contact: { email: "visitor@example.test" },
        inbound: {
            from: "Visitor <visitor@example.test>",
            subject: "Re: Your enquiry",
            text: "Thanks, that answers my question.",
            created_at: "2026-12-27T12:00:00.000Z",
            headers: { "In-Reply-To": "<outgoing@example.test>", References: "<outgoing@example.test>" },
        },
    });
    try {
        const response = await fixture.api.POST(new Request("https://example.test/api/webhooks/resend", {
            method: "POST", body: '{"raw":true}', headers: { "content-type": "application/json", "svix-id": "evt_fixture_1", "svix-timestamp": "1", "svix-signature": "valid-fixture" },
        }));
        assert.equal(response.status, 204);
        const stored = fixture.calls.find((call) => call.table === "contact_message_inbound_replies" && call.operation === "upsert");
        assert.equal(stored.values.contact_message_id, "message_fixture_1");
        assert.equal(stored.values.from_email, "visitor@example.test");
        assert.equal(stored.values.body, "Thanks, that answers my question.");
        assert.deepEqual(stored.options, { onConflict: "provider_email_id", ignoreDuplicates: true });
    } finally { fixture.restore(); }
});

test("inbound reply from another address is not attached to a contact conversation", async () => {
    const fixture = webhookFixture({
        event: { type: "email.received", data: { email_id: "email_inbound_1" } },
        reply: { id: "reply_fixture_1", contact_message_id: "message_fixture_1" },
        contact: { email: "visitor@example.test" },
        inbound: {
            from: "Impostor <other@example.test>",
            subject: "Re: Your enquiry",
            text: "This must not be attached.",
            created_at: "2026-12-27T12:00:00.000Z",
            headers: { "In-Reply-To": "<outgoing@example.test>" },
        },
    });
    try {
        const response = await fixture.api.POST(new Request("https://example.test/api/webhooks/resend", {
            method: "POST", body: '{"raw":true}', headers: { "content-type": "application/json", "svix-id": "evt_fixture_1", "svix-timestamp": "1", "svix-signature": "valid-fixture" },
        }));
        assert.equal(response.status, 204);
        assert.equal(fixture.calls.some((call) => call.table === "contact_message_inbound_replies"), false);
        assert.ok(fixture.receipts.some((receipt) => receipt.svix_id === "evt_fixture_1"));
    } finally { fixture.restore(); }
});
