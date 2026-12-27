-- Persist Resend notification delivery and verified webhook/inbound events.
-- Requires the server-only SUPABASE_SECRET_KEY for application updates.
-- Never run from the application build; review and apply manually per environment.
begin;

alter table public.contact_messages
    add column if not exists notification_status text
        check (notification_status is null or notification_status in ('pending','accepted','delayed','delivered','bounced','complained','failed','suppressed')),
    add column if not exists notification_provider_id text,
    add column if not exists notification_failure_code text;

create unique index if not exists contact_messages_notification_provider_id_uidx
    on public.contact_messages (notification_provider_id)
    where notification_provider_id is not null;

alter table public.contact_message_replies
    drop constraint if exists contact_message_replies_status_check;
alter table public.contact_message_replies
    add constraint contact_message_replies_status_check
        check (status in ('pending','accepted','delayed','delivered','bounced','complained','failed','suppressed'));
alter table public.contact_message_replies
    add column if not exists provider_message_header_id text;
create unique index if not exists contact_message_replies_provider_header_uidx
    on public.contact_message_replies (provider_message_header_id)
    where provider_message_header_id is not null;

-- Reset all client grants on this migration-owned table and grant only the
-- columns used by the authenticated administrator reply workflow.
revoke all on table public.contact_message_replies from public, anon, authenticated;
do $$
declare
    target_columns text;
begin
    select string_agg(format('%I', a.attname), ', ' order by a.attnum)
    into target_columns
    from pg_attribute a
    where a.attrelid = 'public.contact_message_replies'::regclass
      and a.attnum > 0 and not a.attisdropped;
    if target_columns is not null then
        execute format(
            'revoke all privileges (%s) on table public.contact_message_replies from public, anon, authenticated',
            target_columns
        );
    end if;
end
$$;
grant select on table public.contact_message_replies to authenticated;
grant insert (contact_message_id, idempotency_key, sent_by, recipient, subject, body, status)
    on table public.contact_message_replies to authenticated;
grant update (status, provider_message_id, failure_code, accepted_at)
    on table public.contact_message_replies to authenticated;
grant select on table public.contact_message_replies to service_role;
grant update (status, failure_code, provider_message_header_id)
    on table public.contact_message_replies to service_role;
grant select (id, email, notification_status, notification_provider_id)
    on table public.contact_messages to service_role;
grant update (notification_status, notification_provider_id, notification_failure_code)
    on table public.contact_messages to service_role;

create table if not exists public.resend_webhook_events (
    svix_id text primary key,
    event_type text not null,
    provider_email_id text,
    processed_at timestamptz not null default now()
);
alter table public.resend_webhook_events enable row level security;
revoke all on table public.resend_webhook_events from public, anon, authenticated;
do $$
declare
    target_columns text;
begin
    select string_agg(format('%I', a.attname), ', ' order by a.attnum)
    into target_columns
    from pg_attribute a
    where a.attrelid = 'public.resend_webhook_events'::regclass
      and a.attnum > 0 and not a.attisdropped;
    if target_columns is not null then
        execute format(
            'revoke all privileges (%s) on table public.resend_webhook_events from public, anon, authenticated',
            target_columns
        );
    end if;
end
$$;
grant insert on table public.resend_webhook_events to service_role;
drop policy if exists resend_webhook_events_admin_read on public.resend_webhook_events;

create table if not exists public.contact_message_inbound_replies (
    id uuid primary key default gen_random_uuid(),
    contact_message_id uuid not null references public.contact_messages (id) on delete cascade,
    provider_email_id text not null unique,
    from_email text not null,
    subject text not null,
    body text not null,
    received_at timestamptz not null,
    created_at timestamptz not null default now()
);
create index if not exists contact_message_inbound_replies_conversation_created_idx
    on public.contact_message_inbound_replies (contact_message_id, received_at);
alter table public.contact_message_inbound_replies enable row level security;
revoke all on table public.contact_message_inbound_replies from public, anon, authenticated;
do $$
declare
    target_columns text;
begin
    select string_agg(format('%I', a.attname), ', ' order by a.attnum)
    into target_columns
    from pg_attribute a
    where a.attrelid = 'public.contact_message_inbound_replies'::regclass
      and a.attnum > 0 and not a.attisdropped;
    if target_columns is not null then
        execute format(
            'revoke all privileges (%s) on table public.contact_message_inbound_replies from public, anon, authenticated',
            target_columns
        );
    end if;
end
$$;
grant select on table public.contact_message_inbound_replies to authenticated;
grant insert on table public.contact_message_inbound_replies to service_role;
drop policy if exists contact_message_inbound_replies_admin_read on public.contact_message_inbound_replies;
create policy contact_message_inbound_replies_admin_read
    on public.contact_message_inbound_replies for select to authenticated
    using (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Retain webhook delivery rows for audit/deduplication; periodically prune rows
-- older than 90 days only after confirming provider replay needs. Inbound reply
-- bodies follow the contact-message retention policy and are not automatically pruned.
commit;
