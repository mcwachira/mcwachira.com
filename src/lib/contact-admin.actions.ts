
"use server";

import { Resend } from "resend";
import { revalidatePath } from "next/cache";
import { getAdminClient } from "@/integrations/supabase/admin";

type MessageStatus = "new" | "read" | "replied" | "archived";
const uuidPattern = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function markMessageReplied(
    supabase: Awaited<ReturnType<typeof getAdminClient>>,
    contactMessageId: string,
) {
    const { data, error } = await supabase
        .from("contact_messages")
        .update({ status: "replied" })
        .eq("id", contactMessageId)
        .select("id")
        .maybeSingle();

    return !error && Boolean(data);
}

function refreshMessageInbox() {
    try { revalidatePath("/admin/messages"); return true; } catch { return false; }
}

function refreshAdminInboxLayout() {
    try { revalidatePath("/admin", "layout"); return true; } catch { return false; }
}


export type MessageListInput = {
    page?: number;
    status?: MessageStatus | "all";
    search?: string;
    sort?: "newest" | "oldest";
};

export async function listMessages(input: MessageListInput = {}) {
    const supabase = await getAdminClient();
    const pageSize = 20;
    const page = Number.isSafeInteger(input.page) ? Math.min(100_000, Math.max(1, input.page!)) : 1;
    const status = ["all", "new", "read", "replied", "archived"].includes(input.status ?? "all")
        ? (input.status ?? "all")
        : "all";
    const sort = input.sort === "oldest" ? "oldest" : "newest";
    // Restrict PostgREST OR grammar characters before composing a text search.
    const search = typeof input.search === "string"
        ? input.search.replace(/[^\p{L}\p{N} @._-]/gu, " ").trim().slice(0, 100)
        : "";

    const countQuery = (messageStatus?: MessageStatus) => {
        let query = supabase.from("contact_messages").select("id", { count: "exact", head: true });
        if (messageStatus) query = query.eq("status", messageStatus);
        return query;
    };
    let messagesQuery = supabase
        .from("contact_messages")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: sort === "oldest" })
        .order("id", { ascending: sort === "oldest" })
        .range((page - 1) * pageSize, page * pageSize - 1);
    if (status !== "all") messagesQuery = messagesQuery.eq("status", status);
    if (search) {
        if (uuidPattern.test(search)) {
            messagesQuery = messagesQuery.eq("id", search);
        } else {
            const term = `%${search}%`;
            messagesQuery = messagesQuery.or(`name.ilike.${term},email.ilike.${term},message.ilike.${term}`);
        }
    }

    const [{ data, count, error }, ...countResults] = await Promise.all([
        messagesQuery,
        countQuery(),
        countQuery("new"),
        countQuery("read"),
        countQuery("replied"),
        countQuery("archived"),
    ]);
    if (error) throw new Error(`Could not load messages: ${error.message}`);
    const countError = countResults.find((result) => result.error)?.error;
    if (countError) throw new Error(`Could not count messages: ${countError.message}`);

    const pageMessages = data ?? [];
    const messageIds = pageMessages.map((message) => message.id);
    let replies: Array<{
        id: string; contact_message_id: string; recipient: string; subject: string; body: string;
        status: "pending" | "accepted" | "delayed" | "delivered" | "bounced" | "complained" | "failed" | "suppressed"; provider_message_id: string | null;
        failure_code: string | null; created_at: string; accepted_at: string | null;
    }> = [];
    let inboundReplies: Array<{
        id: string; contact_message_id: string; provider_email_id: string; from_email: string;
        subject: string; body: string; received_at: string;
    }> = [];
    if (messageIds.length) {
        const [{ data: pageReplies, error: repliesError }, { data: inbound, error: inboundError }] = await Promise.all([
            supabase
                .from("contact_message_replies")
                .select("id,contact_message_id,recipient,subject,body,status,provider_message_id,failure_code,created_at,accepted_at")
                .in("contact_message_id", messageIds)
                .order("created_at", { ascending: true })
                .limit(500),
            supabase
                .from("contact_message_inbound_replies")
                .select("id,contact_message_id,provider_email_id,from_email,subject,body,received_at")
                .in("contact_message_id", messageIds)
                .order("received_at", { ascending: true })
                .limit(500),
        ]);
        if (repliesError) throw new Error(`Could not load message replies: ${repliesError.message}`);
        if (inboundError) throw new Error(`Could not load incoming email replies: ${inboundError.message}`);
        replies = pageReplies ?? [];
        inboundReplies = inbound ?? [];
    }

    return {
        messages: pageMessages.map((message) => ({
            ...message,
            status: (["new", "read", "replied", "archived"] as const).includes(message.status as MessageStatus)
                ? message.status as MessageStatus
                : "new" as const,
            replies: replies.filter((reply) => reply.contact_message_id === message.id),
            inboundReplies: inboundReplies.filter((reply) => reply.contact_message_id === message.id),
        })),
        page,
        pageSize,
        total: count ?? 0,
        counts: {
            all: countResults[0].count ?? 0,
            new: countResults[1].count ?? 0,
            read: countResults[2].count ?? 0,
            replied: countResults[3].count ?? 0,
            archived: countResults[4].count ?? 0,
        },
    };
}

export async function sendContactReply(input: {
    contactMessageId: string;
    idempotencyKey: string;
    subject: string;
    body: string;
}) {
    if (!input || typeof input !== "object") throw new Error("A reply is required.");
    const { contactMessageId, idempotencyKey } = input;
    const subject = typeof input.subject === "string" ? input.subject.trim() : "";
    const body = typeof input.body === "string" ? input.body.trim() : "";
    if (!uuidPattern.test(contactMessageId) || !uuidPattern.test(idempotencyKey)) {
        throw new Error("The message or reply identifier is invalid.");
    }
    if (!subject || subject.length > 200 || /[\r\n]/.test(subject)) {
        throw new Error("Enter a subject of up to 200 characters on one line.");
    }
    if (body.length < 1 || body.length > 20000) {
        throw new Error("Enter a reply of up to 20,000 characters.");
    }

    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM_EMAIL?.trim();
    const replyTo = process.env.RESEND_INBOUND_EMAIL?.trim();
    if (!apiKey || !from || /[\r\n]/.test(from)) {
        throw new Error("Email replies are not configured. Set a Resend API key and verified sender.");
    }
    const safeReplyTo = replyTo && emailPattern.test(replyTo) ? replyTo : undefined;

    // Every Server Action is an untrusted entry point: authorize here, then
    // derive the recipient and sending administrator from Supabase records.
    const supabase = await getAdminClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) throw new Error("Administrator authentication is required.");

    const { data: message, error: messageError } = await supabase
        .from("contact_messages")
        .select("id,email")
        .eq("id", contactMessageId)
        .maybeSingle();
    if (messageError) throw new Error("Could not load the contact message.");
    if (!message || !emailPattern.test(message.email)) {
        throw new Error("The contact message has no valid reply address.");
    }

    const { data: existing, error: existingError } = await supabase
        .from("contact_message_replies")
        .select("id,contact_message_id,recipient,subject,body,status,provider_message_id")
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();
    if (existingError) throw new Error("Could not check the reply submission.");
    if (existing && (existing.contact_message_id !== contactMessageId || existing.recipient !== message.email || existing.subject !== subject || existing.body !== body)) {
        throw new Error("This reply key was already used for different content. Start a new reply.");
    }
    if (existing && existing.status !== "pending" && existing.status !== "failed") {
        const inboxUpdated = await markMessageReplied(supabase, contactMessageId);
        const cacheInvalidated = refreshMessageInbox();
        return { ok: true as const, status: existing.status, replyId: existing.id, duplicate: true, inboxUpdated, cacheInvalidated };
    }

    let replyId = existing?.id;
    if (!existing) {
        const { data: created, error: createError } = await supabase
            .from("contact_message_replies")
            .insert({
                contact_message_id: contactMessageId,
                idempotency_key: idempotencyKey,
                sent_by: user.id,
                recipient: message.email,
                subject,
                body,
                status: "pending",
            })
            .select("id")
            .maybeSingle();
        if (createError || !created) {
            // A parallel request may have inserted the unique key first.
            if (createError?.code !== "23505") throw new Error("Could not prepare the reply for sending.");
            const { data: raced, error: raceError } = await supabase
                .from("contact_message_replies")
                .select("id,contact_message_id,recipient,subject,body,status,provider_message_id")
                .eq("idempotency_key", idempotencyKey)
                .maybeSingle();
            if (raceError || !raced || raced.contact_message_id !== contactMessageId || raced.recipient !== message.email || raced.subject !== subject || raced.body !== body) {
                throw new Error("Could not safely resolve the duplicate reply submission.");
            }
            if (raced.status !== "pending" && raced.status !== "failed") {
                const inboxUpdated = await markMessageReplied(supabase, contactMessageId);
                const cacheInvalidated = refreshMessageInbox();
                return { ok: true as const, status: raced.status, replyId: raced.id, duplicate: true, inboxUpdated, cacheInvalidated };
            }
            replyId = raced.id;
        } else {
            replyId = created.id;
        }
    } else if (existing.status === "failed") {
        const { data: claimed, error: claimError } = await supabase
            .from("contact_message_replies")
            .update({ status: "pending", failure_code: null })
            .eq("id", existing.id)
            .eq("status", "failed")
            .select("id")
            .maybeSingle();
        if (claimError || !claimed) throw new Error("This reply is already being retried. Refresh the inbox before trying again.");
    }
    if (!replyId) throw new Error("Could not prepare the reply for sending.");

    try {
        const result = await new Resend(apiKey).emails.send({
            from,
            to: message.email,
            ...(safeReplyTo ? { replyTo: safeReplyTo } : {}),
            subject,
            text: body,
        }, { idempotencyKey });
        if (result.error || !result.data?.id) {
            const failureCode = result.error?.name ?? "provider_error";
            await supabase.from("contact_message_replies").update({ status: "failed", failure_code: failureCode }).eq("id", replyId);
            return { ok: false as const, message: "The email provider did not accept the reply. You can retry safely." };
        }

        const { error: saveError } = await supabase
            .from("contact_message_replies")
            .update({ status: "accepted", provider_message_id: result.data.id, failure_code: null, accepted_at: new Date().toISOString() })
            .eq("id", replyId);
        if (saveError) throw new Error("The provider accepted the reply, but its status could not be saved. Retry with the same reply form to safely reconcile it.");
        const inboxUpdated = await markMessageReplied(supabase, contactMessageId);
        const cacheInvalidated = refreshMessageInbox();
        return { ok: true as const, status: "accepted" as const, replyId, duplicate: false, inboxUpdated, cacheInvalidated };
    } catch (error) {
        if (error instanceof Error && (error.message.startsWith("The provider accepted") || error.message.startsWith("The email was accepted"))) throw error;
        await supabase.from("contact_message_replies").update({ status: "failed", failure_code: "send_error" }).eq("id", replyId);
        return { ok: false as const, message: "The reply could not be confirmed by the email provider. Retry this same reply safely." };
    }
}

export async function setMessageStatus(input: {
    id: string;
    status: MessageStatus;
}) {
    if (
        !input ||
        typeof input.id !== "string" ||
        !input.id.trim()
    ) {
        throw new Error("A valid message ID is required.");
    }

    const allowedStatuses: MessageStatus[] = [
        "new",
        "read",
        "replied",
        "archived",
    ];

    if (!allowedStatuses.includes(input.status)) {
        throw new Error("Invalid message status.");
    }

    const supabase = await getAdminClient();

    const { data, error } = await supabase
        .from("contact_messages")
        .update({
            status: input.status,
        })
        .eq("id", input.id)
        .select("id")
        .maybeSingle();

    if (error) {
        throw new Error(`Could not update message: ${error.message}`);
    }

    if (!data) {
        throw new Error("Message not found or could not be updated.");
    }

    return { ok: true as const, cacheInvalidated: refreshAdminInboxLayout() };
}

export async function deleteMessage(input: { id: string }) {
    if (
        !input ||
        typeof input.id !== "string" ||
        !input.id.trim()
    ) {
        throw new Error("A valid message ID is required.");
    }

    const supabase = await getAdminClient();

    const { data, error } = await supabase
        .from("contact_messages")
        .delete()
        .eq("id", input.id)
        .select("id")
        .maybeSingle();

    if (error) {
        throw new Error(`Could not delete message: ${error.message}`);
    }

    if (!data) {
        throw new Error("Message not found or could not be deleted.");
    }

    return { ok: true as const, cacheInvalidated: refreshAdminInboxLayout() };
}
