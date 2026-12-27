-- Consent-gated, pseudonymous first-party analytics events.
-- Client writes are only accepted by the server ingestion route using the
-- SUPABASE_SECRET_KEY API key. `service_role` grants below name PostgreSQL's
-- database role and do not require the deprecated JWT-based API key.
-- anon/authenticated never receive direct INSERT access to this table.
begin;

create table if not exists public.analytics_events (
    id uuid primary key default gen_random_uuid(),
    visitor_id uuid not null,
    session_id uuid not null,
    path text not null check (path like '/%' and path not like '//%' and length(path) <= 500),
    referrer_domain text check (referrer_domain is null or length(referrer_domain) <= 253),
    created_at timestamptz not null default now(),
    event_type text not null default 'page_view',
    content_type text,
    content_slug text,
    target_type text
);

-- Additive safeguards for databases that already have the initial page-view table.
alter table public.analytics_events
    add column if not exists event_type text not null default 'page_view',
    add column if not exists content_type text,
    add column if not exists content_slug text,
    add column if not exists target_type text;

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conrelid = 'public.analytics_events'::regclass
          and conname = 'analytics_events_event_type_check'
    ) then
        alter table public.analytics_events
            add constraint analytics_events_event_type_check
            check (event_type in ('page_view', 'outbound_click', 'contact_submit')) not valid;
    end if;
    if not exists (
        select 1 from pg_constraint
        where conrelid = 'public.analytics_events'::regclass
          and conname = 'analytics_events_content_identity_check'
    ) then
        alter table public.analytics_events
            add constraint analytics_events_content_identity_check
            check (
                (content_type is null and content_slug is null)
                or (
                    content_type is not null and content_slug is not null
                    and content_type in ('project', 'article')
                    and content_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
                )
            ) not valid;
    end if;
    if not exists (
        select 1 from pg_constraint
        where conrelid = 'public.analytics_events'::regclass
          and conname = 'analytics_events_target_type_check'
    ) then
        alter table public.analytics_events
            add constraint analytics_events_target_type_check
            check (target_type is null or target_type in ('github', 'live', 'external')) not valid;
    end if;
    if not exists (
        select 1 from pg_constraint
        where conrelid = 'public.analytics_events'::regclass
          and conname = 'analytics_events_event_shape_check'
    ) then
        alter table public.analytics_events
            add constraint analytics_events_event_shape_check
            check (
                (event_type in ('page_view', 'contact_submit') and target_type is null)
                or (event_type = 'outbound_click' and target_type is not null)
            ) not valid;
    end if;
end $$;

alter table public.analytics_events validate constraint analytics_events_event_type_check;
alter table public.analytics_events validate constraint analytics_events_content_identity_check;
alter table public.analytics_events validate constraint analytics_events_target_type_check;
alter table public.analytics_events validate constraint analytics_events_event_shape_check;

create index if not exists analytics_events_created_at_idx
    on public.analytics_events (created_at desc);
create index if not exists analytics_events_path_created_at_idx
    on public.analytics_events (path, created_at desc);
create index if not exists analytics_events_visitor_created_at_idx
    on public.analytics_events (visitor_id, created_at desc);
create index if not exists analytics_events_type_created_at_idx
    on public.analytics_events (event_type, created_at desc);
create index if not exists analytics_events_content_created_at_idx
    on public.analytics_events (content_type, content_slug, created_at desc)
    where content_type is not null;

alter table public.analytics_events enable row level security;
revoke all on table public.analytics_events from public, anon, authenticated;
do $$
declare
    target_columns text;
begin
    select string_agg(format('%I', a.attname), ', ' order by a.attnum)
    into target_columns
    from pg_attribute a
    where a.attrelid = 'public.analytics_events'::regclass
      and a.attnum > 0 and not a.attisdropped;
    if target_columns is not null then
        execute format(
            'revoke all privileges (%s) on table public.analytics_events from public, anon, authenticated',
            target_columns
        );
    end if;
end
$$;
grant insert on table public.analytics_events to service_role;
grant select on table public.analytics_events to authenticated;

drop policy if exists analytics_events_admin_read on public.analytics_events;
create policy analytics_events_admin_read
    on public.analytics_events for select to authenticated
    using (public.has_role(auth.uid(), 'admin'::public.app_role));

drop policy if exists analytics_events_public_insert on public.analytics_events;

-- Existing row `id` is also the ingestion event identifier. The primary key
-- rejects retries with the same client-generated UUID without double counting.
-- Retention remains an owner-managed Supabase Cron configuration. Suggested
-- policy: delete events older than 90 days after reviewing reporting needs.

commit;
