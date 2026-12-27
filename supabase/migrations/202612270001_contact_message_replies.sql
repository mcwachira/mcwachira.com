-- Administrator-authored replies to public contact messages.
-- Apply only after reviewing in the intended Supabase project.
begin;

create table if not exists public.contact_message_replies (
    id uuid primary key default gen_random_uuid(),
    contact_message_id uuid not null references public.contact_messages (id) on delete cascade,
    idempotency_key uuid not null unique,
    sent_by uuid not null references auth.users (id),
    recipient text not null,
    subject text not null,
    body text not null,
    status text not null default 'pending'
        check (status in ('pending', 'accepted', 'failed')),
    provider_message_id text,
    failure_code text,
    created_at timestamptz not null default now(),
    accepted_at timestamptz
);

create index if not exists contact_message_replies_conversation_created_idx
    on public.contact_message_replies (contact_message_id, created_at);

alter table public.contact_message_replies enable row level security;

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

drop policy if exists contact_message_replies_admin_select
    on public.contact_message_replies;
create policy contact_message_replies_admin_select
    on public.contact_message_replies
    for select to authenticated
    using (public.has_role(auth.uid(), 'admin'::public.app_role));

drop policy if exists contact_message_replies_admin_insert
    on public.contact_message_replies;
create policy contact_message_replies_admin_insert
    on public.contact_message_replies
    for insert to authenticated
    with check (
        public.has_role(auth.uid(), 'admin'::public.app_role)
        and sent_by = auth.uid()
    );

drop policy if exists contact_message_replies_admin_update
    on public.contact_message_replies;
create policy contact_message_replies_admin_update
    on public.contact_message_replies
    for update to authenticated
    using (public.has_role(auth.uid(), 'admin'::public.app_role))
    with check (public.has_role(auth.uid(), 'admin'::public.app_role));

commit;
