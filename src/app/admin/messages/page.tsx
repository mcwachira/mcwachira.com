import { listMessages } from "@/lib/contact-admin.actions";
import MessagesClient from "./messages-client";
import { getAdminClient } from "@/integrations/supabase/admin";

const validStatuses = ["new", "read", "replied", "archived"] as const;

export default async function AdminMessagesPage({
    searchParams,
}: {
    searchParams: Promise<{ message?: string }>;
}) {
    await getAdminClient(true);
    const { message } = await searchParams;
    const initialMessageId = message && /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(message)
        ? message
        : undefined;
    const initialPage = await listMessages({ page: 1, search: initialMessageId });

    const normalizedPage = {
        ...initialPage,
        messages: initialPage.messages.map((message) => ({
            ...message,
            status: validStatuses.includes(
                message.status as (typeof validStatuses)[number],
            )
                ? (message.status as (typeof validStatuses)[number])
                : "new",
        })),
    };

    const refreshKey = JSON.stringify(normalizedPage.messages.map(({ id, status, replies, inboundReplies }) => [
        id,
        status,
        replies.map((reply) => [reply.id, reply.status, reply.created_at]),
        inboundReplies.map((reply) => [reply.id, reply.received_at]),
    ]));

    return <MessagesClient key={refreshKey} initialPage={normalizedPage} initialMessageId={initialMessageId} />;
}
