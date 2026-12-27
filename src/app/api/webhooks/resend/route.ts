import { Resend } from "resend";
import { createPrivilegedClient } from "@/integrations/supabase/privileged";

type EventRecord = { type?: unknown; data?: Record<string, unknown> };
type DeliveryStatus = "accepted" | "delayed" | "delivered" | "bounced" | "complained" | "failed" | "suppressed";

const statusForEvent: Record<string, DeliveryStatus | undefined> = {
    "email.sent": "accepted",
    "email.delivery_delayed": "delayed",
    "email.delivered": "delivered",
    "email.bounced": "bounced",
    "email.complained": "complained",
    "email.failed": "failed",
    "email.suppressed": "suppressed",
};
const statusRank: Record<DeliveryStatus, number> = { accepted: 1, delayed: 2, failed: 3, delivered: 4, bounced: 4, complained: 4, suppressed: 4 };

function normalizeMessageId(value: string) {
    return value.trim().replace(/^<|>$/g, "");
}

function extractEmail(value: string) {
    const match = value.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    return match?.[0]?.toLowerCase() ?? null;
}

async function readRawBody(request: Request) {
    const reader = request.body?.getReader();
    if (!reader) return "";
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 1_000_000) {
            await reader.cancel();
            return null;
        }
        chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return new TextDecoder().decode(bytes);
}

async function insertWebhookReceipt(supabase: ReturnType<typeof createPrivilegedClient>, svixId: string, type: string, emailId: string | null) {
    const { error } = await supabase.from("resend_webhook_events").upsert({ svix_id: svixId, event_type: type, provider_email_id: emailId }, { onConflict: "svix_id", ignoreDuplicates: true });
    if (error) throw new Error("Could not persist the webhook receipt.");
}

async function updateLifecycle(supabase: ReturnType<typeof createPrivilegedClient>, emailId: string, status: DeliveryStatus, messageId: string | null) {
    const { data: notification, error: notificationReadError } = await supabase.from("contact_messages").select("id,notification_status").eq("notification_provider_id", emailId).maybeSingle();
    if (notificationReadError) throw new Error("Could not read notification lifecycle state.");
    if (notification) {
        const current = notification.notification_status as DeliveryStatus | null;
        if (!current || (statusRank[status] ?? 0) >= (statusRank[current] ?? 0)) {
            const { error } = await supabase.from("contact_messages").update({ notification_status: status, notification_failure_code: ["bounced", "complained", "failed", "suppressed"].includes(status) ? status : null }).eq("id", notification.id);
            if (error) throw new Error("Could not update notification lifecycle state.");
        }
    }
    const { data: reply, error: replyReadError } = await supabase.from("contact_message_replies").select("id,status").eq("provider_message_id", emailId).maybeSingle();
    if (replyReadError) throw new Error("Could not read reply lifecycle state.");
    if (reply) {
        const current = reply.status as DeliveryStatus | "pending";
        if ((statusRank[status] ?? 0) >= (statusRank[current as DeliveryStatus] ?? 0)) {
            const { error } = await supabase.from("contact_message_replies").update({ status, failure_code: ["bounced", "complained", "failed", "suppressed"].includes(status) ? status : null, ...(messageId ? { provider_message_header_id: messageId } : {}) }).eq("id", reply.id);
            if (error) throw new Error("Could not update reply lifecycle state.");
        }
    }
}

async function saveInboundReply(supabase: ReturnType<typeof createPrivilegedClient>, resend: Resend, data: Record<string, unknown>) {
    const emailId = typeof data.email_id === "string" ? data.email_id : "";
    if (!emailId) return;
    const received = await resend.emails.receiving.get(emailId);
    if (received.error || !received.data) throw new Error("Could not retrieve the inbound message.");
    const inbound = received.data;
    const sender = extractEmail(inbound.from);
    const headerEntries = Object.entries(inbound.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value] as const);
    const inReplyTo = headerEntries.find(([key]) => key === "in-reply-to")?.[1] ?? "";
    const references = headerEntries.find(([key]) => key === "references")?.[1] ?? "";
    const candidates = [inReplyTo, ...references.split(/\s+/)].filter(Boolean).map(normalizeMessageId);
    if (!sender || !candidates.length) return;

    let matched: { id: string; contact_message_id: string } | null = null;
    for (const messageId of candidates) {
        const { data: row, error } = await supabase.from("contact_message_replies").select("id,contact_message_id").eq("provider_message_header_id", `<${messageId}>`).maybeSingle();
        if (error) throw new Error("Could not match the inbound conversation.");
        if (row) { matched = row; break; }
        const { data: exactRow, error: exactError } = await supabase.from("contact_message_replies").select("id,contact_message_id").eq("provider_message_header_id", messageId).maybeSingle();
        if (exactError) throw new Error("Could not match the inbound conversation.");
        if (exactRow) { matched = exactRow; break; }
    }
    if (!matched) return;
    const { data: source, error: sourceError } = await supabase.from("contact_messages").select("email").eq("id", matched.contact_message_id).maybeSingle();
    if (sourceError) throw new Error("Could not validate the inbound sender.");
    if (!source || source.email.toLowerCase() !== sender) return;

    const text = (inbound.text ?? "").trim().slice(0, 20000);
    const subject = inbound.subject.replace(/[\r\n]/g, " ").slice(0, 500) || "Reply to your enquiry";
    if (!text) return;
    const { error } = await supabase.from("contact_message_inbound_replies").upsert({
        contact_message_id: matched.contact_message_id,
        provider_email_id: emailId,
        from_email: sender,
        subject,
        body: text,
        received_at: inbound.created_at,
    }, { onConflict: "provider_email_id", ignoreDuplicates: true });
    if (error) throw new Error("Could not save the inbound reply.");
}

export async function POST(request: Request) {
    const secret = process.env.RESEND_WEBHOOK_SECRET;
    const apiKey = process.env.RESEND_API_KEY;
    if (!secret || !apiKey || !process.env.SUPABASE_SECRET_KEY) return new Response("Webhook is not configured", { status: 503 });
    const body = await readRawBody(request);
    if (body === null) return new Response("Payload too large", { status: 413 });
    const id = request.headers.get("svix-id");
    const timestamp = request.headers.get("svix-timestamp");
    const signature = request.headers.get("svix-signature");
    if (!id || !timestamp || !signature) return new Response("Missing signature headers", { status: 400 });

    const resend = new Resend(apiKey);
    let event: EventRecord;
    try {
        event = resend.webhooks.verify({ payload: body, headers: { id, timestamp, signature }, webhookSecret: secret }) as unknown as EventRecord;
    } catch {
        return new Response("Invalid webhook signature", { status: 400 });
    }
    if (typeof event.type !== "string" || !event.data || typeof event.data !== "object") return new Response("Invalid event payload", { status: 400 });
    const svixId = id;
    const emailId = typeof event.data.email_id === "string" ? event.data.email_id : null;

    try {
        const supabase = createPrivilegedClient();
        if (event.type === "email.received") {
            await saveInboundReply(supabase, resend, event.data);
        } else {
            const status = statusForEvent[event.type];
            if (status && emailId) {
                const messageId = typeof event.data.message_id === "string" ? event.data.message_id : null;
                await updateLifecycle(supabase, emailId, status, messageId);
            }
        }
        await insertWebhookReceipt(supabase, svixId, event.type, emailId);
        return new Response(null, { status: 204 });
    } catch {
        // A non-2xx lets Resend retry; status updates and inbound upserts are idempotent.
        return new Response("Webhook processing failed", { status: 500 });
    }
}
