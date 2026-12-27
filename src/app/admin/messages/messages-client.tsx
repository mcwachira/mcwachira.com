"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
    deleteMessage,
    listMessages,
    sendContactReply,
    setMessageStatus,
} from "@/lib/contact-admin.actions";
import { finishAdminAction, startAdminAction } from "@/lib/admin/action-feedback";

type MessageStatus = "new" | "read" | "replied" | "archived";

type ContactMessage = {
    id: string;
    name: string;
    email: string;
    message: string;
    company?: string | null;
    project_type?: string | null;
    timeline?: string | null;
    budget?: string | null;
    status: MessageStatus;
    read?: boolean;
    created_at: string;
    notification_status: "pending" | "accepted" | "delayed" | "delivered" | "bounced" | "complained" | "failed" | "suppressed" | null;
    notification_failure_code: string | null;
    replies: ContactReply[];
    inboundReplies: ContactInboundReply[];
};

type ContactInboundReply = {
    id: string;
    provider_email_id: string;
    from_email: string;
    subject: string;
    body: string;
    received_at: string;
};

type ContactReply = {
    id: string;
    recipient: string;
    subject: string;
    body: string;
    status: "pending" | "accepted" | "delayed" | "delivered" | "bounced" | "complained" | "failed" | "suppressed";
    provider_message_id: string | null;
    failure_code: string | null;
    created_at: string;
    accepted_at: string | null;
};

type ReplyDraft = { messageId: string; key: string; subject: string; body: string; failed?: boolean };

type Props = {
    initialMessageId?: string;
    initialPage: {
        messages: ContactMessage[];
        page: number;
        pageSize: number;
        total: number;
        counts: Record<"all" | MessageStatus, number>;
    };
};

const filters: Array<"all" | MessageStatus> = [
    "all",
    "new",
    "read",
    "replied",
    "archived",
];

const statuses: MessageStatus[] = [
    "new",
    "read",
    "replied",
    "archived",
];

function formatDate(value: string) {
    return new Intl.DateTimeFormat("en", {
        dateStyle: "medium",
        timeStyle: "short",
    }).format(new Date(value));
}

function getStatusClass(status: MessageStatus) {
    switch (status) {
        case "new":
            return "bg-blue-500/10 text-blue-700 dark:text-blue-300";
        case "read":
            return "bg-muted text-muted-foreground";
        case "replied":
            return "bg-green-500/10 text-green-700 dark:text-green-300";
        case "archived":
            return "bg-orange-500/10 text-orange-700 dark:text-orange-300";
    }
}

function getStatusLabel(message: ContactMessage) {
    if (message.status === "new") return "Unread";
    if (message.status !== "archived" && message.replies.some((reply) => ["accepted", "delayed", "delivered", "bounced", "complained", "suppressed"].includes(reply.status))) return "Replied";
    if (message.status === "read") return "Awaiting reply";
    return message.status;
}

export default function MessagesClient({ initialPage, initialMessageId }: Props) {
    const router = useRouter();
    const [selectedFilter, setSelectedFilter] = useState<
        "all" | MessageStatus
    >("all");

    const [pending, startTransition] = useTransition();
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);
    const [expandedId, setExpandedId] = useState<string | null>(initialMessageId ?? null);
    const [pageData, setPageData] = useState(initialPage);
    const [replyDraft, setReplyDraft] = useState<ReplyDraft | null>(null);
    const [search, setSearch] = useState(initialMessageId ?? "");
    const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
    const [page, setPage] = useState(initialPage.page);
    const requestNumber = useRef(0);

    const loadPage = useCallback(async (
        nextPage: number,
        status: "all" | MessageStatus,
        query: string,
        order: "newest" | "oldest",
    ) => {
        const requestId = ++requestNumber.current;
        try {
            const result = await listMessages({ page: nextPage, status, search: query, sort: order });
            if (requestId !== requestNumber.current) return false;
            setPageData(result);
            setPage(result.page);
            return true;
        } catch (cause) {
            if (requestId === requestNumber.current) {
                setError(cause instanceof Error ? cause.message : "Could not load messages.");
            }
            return false;
        }
    }, []);

    useEffect(() => {
        const timer = window.setInterval(() => {
            void loadPage(page, selectedFilter, search, sortOrder);
        }, 60_000);
        return () => window.clearInterval(timer);
    }, [loadPage, page, selectedFilter, search, sortOrder]);

    useEffect(() => {
        const timer = window.setTimeout(() => void loadPage(page, selectedFilter, search, sortOrder), 250);
        return () => window.clearTimeout(timer);
    }, [loadPage, page, selectedFilter, search, sortOrder]);

    const items = pageData.messages;
    const counts = pageData.counts;
    const pageCount = Math.max(1, Math.ceil(pageData.total / pageData.pageSize));
    const visibleMessages = items;

    function updateStatus(id: string, status: MessageStatus) {
        setError(null);
        setSuccess(null);
        const feedbackId = `message-status:${id}`;
        startAdminAction(feedbackId, "Updating message status", `Setting this message to ${status}.`);

        startTransition(async () => {
            try {
                const result = await setMessageStatus({ id, status });
                const refreshed = await loadPage(page, selectedFilter, search, sortOrder);
                router.refresh();
                const synced = refreshed && result.cacheInvalidated;
                finishAdminAction(feedbackId, { title: synced ? "Message status updated" : "Message status saved; refresh needs attention", description: synced ? `The message is now ${status}.` : "The database update succeeded, but an inbox cache or list refresh failed.", type: synced ? "success" : "warning" });
                setSuccess(synced ? "Message status updated." : "Message status saved; refresh the inbox to see it.");
            } catch (cause) {
                finishAdminAction(feedbackId, { title: "Message status was not updated", description: cause instanceof Error ? cause.message : "Could not update message.", type: "error" });
                setError(
                    cause instanceof Error
                        ? cause.message
                        : "Could not update message.",
                );
            }
        });
    }

    function toggleMessage(id: string) {
        const isExpanded = expandedId === id;

        setExpandedId(isExpanded ? null : id);

        if (!isExpanded) {
            const message = items.find((item) => item.id === id);

            if (message?.status === "new") {
                updateStatus(id, "read");
            }
        }
    }

    function removeMessage(id: string) {
        if (!window.confirm("Permanently delete this message?")) {
            return;
        }

        setError(null);
        setSuccess(null);
        const feedbackId = `message-delete:${id}`;
        startAdminAction(feedbackId, "Deleting message", "Removing the message from the inbox.");

        startTransition(async () => {
            try {
                const result = await deleteMessage({ id });
                const refreshed = await loadPage(page, selectedFilter, search, sortOrder);
                router.refresh();
                setExpandedId(null);
                const synced = refreshed && result.cacheInvalidated;
                finishAdminAction(feedbackId, { title: synced ? "Message deleted" : "Message deleted; refresh needs attention", description: synced ? "The inbox was refreshed." : "The message was deleted, but an inbox cache or list refresh failed.", type: synced ? "success" : "warning" });
                setSuccess(synced ? "Message deleted." : "Message deleted; refresh the inbox to update the list.");
            } catch (cause) {
                finishAdminAction(feedbackId, { title: "Message was not deleted", description: cause instanceof Error ? cause.message : "Could not delete message.", type: "error" });
                setError(
                    cause instanceof Error
                        ? cause.message
                        : "Could not delete message.",
                );
            }
        });
    }

    function startReply(message: ContactMessage) {
        setReplyDraft({
            messageId: message.id,
            key: crypto.randomUUID(),
            subject: "Re: Your enquiry to Charles Wachira",
            body: `Hi ${message.name},\n\n\n\nRegards,\nCharles`,
        });
    }

    function updateReply(field: "subject" | "body", value: string) {
        setReplyDraft((current) => current ? {
            ...current,
            [field]: value,
            ...(current.failed ? { key: crypto.randomUUID(), failed: false } : {}),
        } : null);
    }

    function submitReply(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!replyDraft) return;
        setError(null);
        setSuccess(null);
        const draft = replyDraft;
        const feedbackId = `message-reply:${draft.key}`;
        startAdminAction(feedbackId, "Sending reply", "Submitting the reply to the email provider.");

        startTransition(async () => {
            try {
                const result = await sendContactReply({
                    contactMessageId: draft.messageId,
                    idempotencyKey: draft.key,
                    subject: draft.subject,
                    body: draft.body,
                });
                if (!result.ok) {
                    setError(result.message);
                    finishAdminAction(feedbackId, { title: "Reply was not accepted", description: result.message, type: "error" });
                    setReplyDraft((current) => current?.key === draft.key ? { ...current, failed: true } : current);
                    return;
                }
                const refreshed = await loadPage(page, selectedFilter, search, sortOrder);
                router.refresh();
                setReplyDraft(null);
                const fullySynced = result.inboxUpdated && result.cacheInvalidated && refreshed;
                const description = fullySynced ? "The provider accepted the email. Delivery has not been confirmed." : `The provider accepted the email, but ${!result.inboxUpdated ? "the conversation status could not be updated" : !result.cacheInvalidated ? "inbox cache refresh failed" : "the inbox list did not refresh"}. Delivery has not been confirmed.`;
                finishAdminAction(feedbackId, { title: fullySynced ? "Reply accepted by email provider" : "Reply accepted; inbox update needs attention", description, type: fullySynced ? "success" : "warning" });
                setSuccess(description);
            } catch (cause) {
                const description = cause instanceof Error ? cause.message : "Could not send the reply.";
                setError(description);
                finishAdminAction(feedbackId, { title: "Reply needs reconciliation", description, type: "error" });
            }
        });
    }

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-2xl font-semibold tracking-tight">
                    Messages
                </h1>

                <p className="mt-1 text-sm text-muted-foreground">
                    Contact enquiries submitted through your website.
                </p>
            </div>

            <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {filters.map((filter) => (
                    <button
                        key={filter}
                        type="button"
                        aria-pressed={selectedFilter === filter}
                        onClick={() => { setSelectedFilter(filter); setPage(1); }}
                        className={`rounded-lg border p-4 text-left transition-colors ${
                            selectedFilter === filter
                                ? "border-foreground"
                                : "hover:bg-muted"
                        }`}
                    >
                        <p className="text-xs capitalize text-muted-foreground">
                            {filter === "all" ? "All messages" : filter}
                        </p>

                        <p className="mt-1 text-2xl font-semibold tabular-nums">
                            {counts[filter]}
                        </p>
                    </button>
                ))}
            </section>

            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                <label className="sr-only" htmlFor="message-search">Search messages</label>
                <input
                    id="message-search"
                    type="search"
                    value={search}
                    onChange={(event) => { setSearch(event.target.value); setPage(1); }}
                    placeholder="Search sender, email, message or ID"
                    className="min-w-0 rounded-md border bg-background px-3 py-2 text-sm"
                />
                <label className="sr-only" htmlFor="message-sort">Sort messages</label>
                <select id="message-sort" value={sortOrder} onChange={(event) => { setSortOrder(event.target.value as "newest" | "oldest"); setPage(1); }} className="rounded-md border bg-background px-3 py-2 text-sm">
                    <option value="newest">Newest first</option>
                    <option value="oldest">Oldest first</option>
                </select>
            </div>

            {error && (
                <div
                    role="alert"
                    className="rounded-md border border-destructive/30 p-3 text-sm text-destructive"
                >
                    {error}
                </div>
            )}

            {success && (
                <p role="status" className="text-sm text-muted-foreground">
                    {success}
                </p>
            )}

            <section className="overflow-hidden rounded-lg border">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
                    <div>
                        <h2 className="font-semibold">
                            {selectedFilter === "all"
                                ? "All enquiries"
                                : `${selectedFilter} enquiries`}
                        </h2>

                        <p className="mt-1 text-sm text-muted-foreground">
                            {pageData.total} matching message
                            {pageData.total === 1 ? "" : "s"}
                        </p>
                    </div>
                </div>

                {visibleMessages.length === 0 ? (
                    <div className="p-10 text-center">
                        <p className="font-medium">No messages found</p>

                        <p className="mt-1 text-sm text-muted-foreground">
                            Messages matching this filter will appear here.
                        </p>
                    </div>
                ) : (
                    <div className="divide-y">
                        {visibleMessages.map((message) => {
                            const expanded = expandedId === message.id;
                            const conversation = [
                                ...message.replies.map((reply) => ({
                                    id: `outbound-${reply.id}`,
                                    direction: "outbound" as const,
                                    subject: reply.subject,
                                    body: reply.body,
                                    timestamp: reply.created_at,
                                    status: reply.status,
                                })),
                                ...message.inboundReplies.map((reply) => ({
                                    id: `inbound-${reply.id}`,
                                    direction: "inbound" as const,
                                    subject: reply.subject,
                                    body: reply.body,
                                    timestamp: reply.received_at,
                                    from: reply.from_email,
                                })),
                            ].sort((first, second) => first.timestamp.localeCompare(second.timestamp));

                            return (
                                <article
                                    key={message.id}
                                    className="p-4 sm:p-5"
                                >
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                toggleMessage(message.id)
                                            }
                                            className="min-w-0 flex-1 text-left"
                                        >
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="font-medium">
                                                    {message.name}
                                                </span>

                                                <span
                                                    className={`rounded-full px-2 py-1 text-xs capitalize ${getStatusClass(message.status)}`}
                                                >
                                                    {getStatusLabel(message)}
                                                </span>
                                            </div>

                                            <p className="mt-1 text-sm text-muted-foreground">
                                                {message.email}
                                            </p>

                                            <p className="mt-2 line-clamp-2 whitespace-pre-wrap text-sm">
                                                {message.message}
                                            </p>
                                        </button>

                                        <div className="shrink-0 text-right">
                                            <p className="text-xs text-muted-foreground">
                                                {formatDate(message.created_at)}
                                            </p>

                                            <button
                                                type="button"
                                                onClick={() =>
                                                    toggleMessage(message.id)
                                                }
                                                className="mt-2 text-xs underline underline-offset-4"
                                            >
                                                {expanded ? "Collapse" : "View"}
                                            </button>
                                        </div>
                                    </div>

                                    {expanded && (
                                        <div className="mt-5 space-y-4 border-t pt-4">
                                            <div>
                                                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                                    Message
                                                </h3>

                                                <p className="mt-2 whitespace-pre-wrap text-sm leading-6">
                                                    {message.message}
                                                </p>
                                            </div>

                                            {message.notification_status && (
                                                <p className="text-xs text-muted-foreground">
                                                    Administrator notification: {message.notification_status === "accepted" ? "accepted by email provider; delivery unconfirmed" : message.notification_status}
                                                    {message.notification_failure_code ? ` (${message.notification_failure_code})` : ""}
                                                </p>
                                            )}

                                            {conversation.length > 0 && (
                                                <section aria-label="Reply history" className="space-y-3 border-t pt-4">
                                                    <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Conversation</h3>
                                                    {conversation.map((reply) => (
                                                        <article key={reply.id} className="border-l-2 pl-3">
                                                            <p className="text-xs text-muted-foreground">
                                                                {formatDate(reply.timestamp)} · {reply.direction === "outbound" ? "Sent by Charles" : `Reply from ${reply.from}`} · {reply.direction === "outbound" ? (reply.status === "accepted" ? "Accepted by email provider; delivery unconfirmed" : reply.status === "pending" ? "Sending" : reply.status) : "Received"}
                                                            </p>
                                                            <p className="mt-1 text-sm font-medium">{reply.subject}</p>
                                                            <p className="mt-1 whitespace-pre-wrap text-sm leading-6">{reply.body}</p>
                                                        </article>
                                                    ))}
                                                </section>
                                            )}

                                            {(message.company ||
                                                message.project_type ||
                                                message.timeline ||
                                                message.budget) && (
                                                <div className="grid gap-3 sm:grid-cols-2">
                                                    {[
                                                        [
                                                            "Company",
                                                            message.company,
                                                        ],
                                                        [
                                                            "Project type",
                                                            message.project_type,
                                                        ],
                                                        [
                                                            "Timeline",
                                                            message.timeline,
                                                        ],
                                                        [
                                                            "Budget",
                                                            message.budget,
                                                        ],
                                                    ]
                                                        .filter(
                                                            (entry) => entry[1],
                                                        )
                                                        .map(([label, value]) => (
                                                            <div key={label}>
                                                                <p className="text-xs text-muted-foreground">
                                                                    {label}
                                                                </p>

                                                                <p className="mt-1 text-sm">
                                                                    {value}
                                                                </p>
                                                            </div>
                                                        ))}
                                                </div>
                                            )}

                                            <div className="flex flex-wrap gap-2">
                                                <button
                                                    type="button"
                                                    disabled={pending}
                                                    onClick={() =>
                                                        startReply(message)
                                                    }
                                                    className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground disabled:opacity-50"
                                                >
                                                    Reply in dashboard
                                                </button>

                                                <select
                                                    aria-label={`Status for ${message.name}`}
                                                    value={message.status}
                                                    disabled={pending}
                                                    onChange={(event) =>
                                                        updateStatus(
                                                            message.id,
                                                            event.target
                                                                .value as MessageStatus,
                                                        )
                                                    }
                                                    className="rounded-md border bg-background px-3 py-2 text-sm"
                                                >
                                                    {statuses.map((status) => (
                                                        <option
                                                            key={status}
                                                            value={status}
                                                        >
                                                            {status}
                                                        </option>
                                                    ))}
                                                </select>

                                                {message.status !== "archived" && (
                                                    <button
                                                        type="button"
                                                        disabled={pending}
                                                        onClick={() =>
                                                            updateStatus(
                                                                message.id,
                                                                "archived",
                                                            )
                                                        }
                                                        className="rounded-md border px-3 py-2 text-sm disabled:opacity-50"
                                                    >
                                                        Archive
                                                    </button>
                                                )}

                                                <button
                                                    type="button"
                                                    disabled={pending}
                                                    onClick={() =>
                                                        removeMessage(message.id)
                                                    }
                                                    className="rounded-md border border-destructive/30 px-3 py-2 text-sm text-destructive disabled:opacity-50"
                                                >
                                                    Delete
                                                </button>
                                            </div>

                                            {replyDraft?.messageId === message.id && (
                                                <form onSubmit={submitReply} className="space-y-3 border-t pt-4">
                                                    <p className="text-sm text-muted-foreground">To: {message.name} &lt;{message.email}&gt;</p>
                                                    <div className="space-y-1.5">
                                                        <label htmlFor={`reply-subject-${message.id}`} className="text-sm font-medium">Subject</label>
                                                        <input
                                                            id={`reply-subject-${message.id}`}
                                                            value={replyDraft.subject}
                                                            onChange={(event) => updateReply("subject", event.target.value)}
                                                            maxLength={200}
                                                            required
                                                            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                                                        />
                                                    </div>
                                                    <div className="space-y-1.5">
                                                        <label htmlFor={`reply-body-${message.id}`} className="text-sm font-medium">Reply</label>
                                                        <textarea
                                                            id={`reply-body-${message.id}`}
                                                            value={replyDraft.body}
                                                            onChange={(event) => updateReply("body", event.target.value)}
                                                            maxLength={20000}
                                                            required
                                                            rows={7}
                                                            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                                                        />
                                                    </div>
                                                    <div className="flex flex-wrap gap-2">
                                                        <button type="submit" disabled={pending} className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground disabled:opacity-50">
                                                            {pending ? "Sending…" : "Send reply"}
                                                        </button>
                                                        <button type="button" disabled={pending} onClick={() => setReplyDraft(null)} className="rounded-md border px-3 py-2 text-sm disabled:opacity-50">Cancel</button>
                                                    </div>
                                                </form>
                                            )}
                                        </div>
                                    )}
                                </article>
                            );
                        })}
                    </div>
                )}
                {pageData.total > pageData.pageSize && (
                    <nav aria-label="Message pages" className="flex flex-wrap items-center justify-between gap-3 border-t p-4">
                        <p className="text-sm text-muted-foreground">Page {page} of {pageCount}</p>
                        <div className="flex gap-2">
                            <button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)} className="rounded-md border px-3 py-2 text-sm disabled:opacity-50">Previous</button>
                            <button type="button" disabled={page >= pageCount} onClick={() => setPage((current) => current + 1)} className="rounded-md border px-3 py-2 text-sm disabled:opacity-50">Next</button>
                        </div>
                    </nav>
                )}
            </section>
        </div>
    );
}
