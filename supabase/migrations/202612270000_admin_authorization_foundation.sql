-- Foundational administrator authorization and RLS policies.
-- Apply before the 202612270001-004 migrations, which call public.has_role.
-- This migration does not provision a particular administrator account.
begin;

do $$
begin
    create type public.app_role as enum ('admin', 'user');
exception
    when duplicate_object then null;
end
$$;

do $$
begin
    if not exists (
        select 1
        from pg_type t
        join pg_namespace n on n.oid = t.typnamespace
        join pg_enum e on e.enumtypid = t.oid
        where n.nspname = 'public'
          and t.typname = 'app_role'
          and e.enumlabel = 'admin'
    ) or not exists (
        select 1
        from pg_type t
        join pg_namespace n on n.oid = t.typnamespace
        join pg_enum e on e.enumtypid = t.oid
        where n.nspname = 'public'
          and t.typname = 'app_role'
          and e.enumlabel = 'user'
    ) then
        raise exception 'public.app_role must contain the admin and user values expected by the application';
    end if;
end
$$;

create table if not exists public.user_roles (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    role public.app_role not null,
    constraint user_roles_user_id_role_key unique (user_id, role)
);
grant usage on type public.app_role to authenticated;

-- Fail rather than silently proceeding if a pre-existing partial table has
-- a structure incompatible with the generated application contract.
do $$
begin
    if not exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'user_roles'
          and column_name = 'id' and data_type = 'uuid' and is_nullable = 'NO'
          and column_default is not null
    ) or not exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'user_roles'
          and column_name = 'user_id' and data_type = 'uuid' and is_nullable = 'NO'
    ) or not exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'user_roles'
          and column_name = 'role' and udt_schema = 'public'
          and udt_name = 'app_role' and is_nullable = 'NO'
    ) then
        raise exception 'public.user_roles does not match the required id/user_id/role schema';
    end if;
    if not exists (
        select 1 from pg_constraint c
        where c.conrelid = 'public.user_roles'::regclass
          and c.contype = 'f'
          and c.conkey = array[(select a.attnum from pg_attribute a where a.attrelid = c.conrelid and a.attname = 'user_id')]::smallint[]
          and c.confrelid = 'auth.users'::regclass
    ) then
        raise exception 'public.user_roles.user_id must reference auth.users(id)';
    end if;
    if not exists (
        select 1 from pg_constraint c
        where c.conrelid = 'public.user_roles'::regclass
          and c.contype = 'u'
          and c.conkey = array[
              (select a.attnum from pg_attribute a where a.attrelid = c.conrelid and a.attname = 'user_id'),
              (select a.attnum from pg_attribute a where a.attrelid = c.conrelid and a.attname = 'role')
          ]::smallint[]
    ) then
        raise exception 'public.user_roles must have a unique (user_id, role) constraint';
    end if;
end
$$;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $function$
    select coalesce(auth.uid() = _user_id, false)
       and exists (
           select 1
           from public.user_roles as assigned_role
           where assigned_role.user_id = _user_id
             and assigned_role.role = _role
       );
$function$;

-- Supabase's migration owner is postgres. Keeping this function owned by the
-- trusted database owner lets its narrowly scoped read avoid RLS recursion.
alter function public.has_role(uuid, public.app_role) owner to postgres;
revoke all on function public.has_role(uuid, public.app_role) from public, anon, authenticated;
grant execute on function public.has_role(uuid, public.app_role) to authenticated;

alter table public.user_roles enable row level security;
revoke all on table public.user_roles from public, anon, authenticated;
grant select on table public.user_roles to authenticated;
drop policy if exists user_roles_admin_select on public.user_roles;
create policy user_roles_admin_select
    on public.user_roles for select to authenticated
    using (public.has_role(auth.uid(), 'admin'::public.app_role));
-- There are deliberately no client insert/update/delete grants or policies.
-- Role assignment is an owner-controlled operation, not a user action.

-- Published content remains readable through its pre-existing public RLS
-- policies. Administrator policies below add access without removing them.
-- Start from no client privileges so pre-existing grants such as TRUNCATE,
-- REFERENCES, TRIGGER, and broad column ACLs cannot survive this migration.
revoke all privileges on table
    public.projects,
    public.experiences,
    public.skills,
    public.site_settings,
    public.posts,
    public.contact_messages
from public, anon, authenticated;

-- Column ACLs are independent of table ACLs. Revoke every explicit column
-- privilege for these client roles, using the live table definitions so this
-- migration does not depend on historical column lists.
do $$
declare
    target_table text;
    target_columns text;
begin
    for target_table in
        select unnest(array[
            'projects', 'experiences', 'skills', 'site_settings', 'posts',
            'contact_messages'
        ]::text[])
    loop
        select string_agg(format('%I', a.attname), ', ' order by a.attnum)
        into target_columns
        from pg_attribute a
        where a.attrelid = to_regclass(format('public.%I', target_table))
          and a.attnum > 0
          and not a.attisdropped;

        if target_columns is not null then
            execute format(
                'revoke all privileges (%s) on table public.%I from public, anon, authenticated',
                target_columns,
                target_table
            );
        end if;
    end loop;
end
$$;

alter table public.projects enable row level security;
grant select on table public.projects to anon, authenticated;
grant insert, update, delete on table public.projects to authenticated;
drop policy if exists projects_admin_manage on public.projects;
create policy projects_admin_manage
    on public.projects for all to authenticated
    using (public.has_role(auth.uid(), 'admin'::public.app_role))
    with check (public.has_role(auth.uid(), 'admin'::public.app_role));

alter table public.experiences enable row level security;
grant select on table public.experiences to anon, authenticated;
grant insert, update, delete on table public.experiences to authenticated;
drop policy if exists experiences_admin_manage on public.experiences;
create policy experiences_admin_manage
    on public.experiences for all to authenticated
    using (public.has_role(auth.uid(), 'admin'::public.app_role))
    with check (public.has_role(auth.uid(), 'admin'::public.app_role));

alter table public.skills enable row level security;
grant select on table public.skills to anon, authenticated;
grant insert, update, delete on table public.skills to authenticated;
drop policy if exists skills_admin_manage on public.skills;
create policy skills_admin_manage
    on public.skills for all to authenticated
    using (public.has_role(auth.uid(), 'admin'::public.app_role))
    with check (public.has_role(auth.uid(), 'admin'::public.app_role));

alter table public.site_settings enable row level security;
grant select on table public.site_settings to anon, authenticated;
grant insert, update, delete on table public.site_settings to authenticated;
drop policy if exists site_settings_public_site_read on public.site_settings;
create policy site_settings_public_site_read
    on public.site_settings for select to anon, authenticated
    using (key = 'site');
drop policy if exists site_settings_admin_manage on public.site_settings;
create policy site_settings_admin_manage
    on public.site_settings for all to authenticated
    using (public.has_role(auth.uid(), 'admin'::public.app_role))
    with check (public.has_role(auth.uid(), 'admin'::public.app_role));

-- The legacy posts table is still read by the admin overview and public
-- published-content loader. GitHub remains the Writing editor's source of
-- truth, so this migration grants no post mutation privileges.
alter table public.posts enable row level security;
grant select on table public.posts to anon, authenticated;
drop policy if exists posts_admin_select on public.posts;
create policy posts_admin_select
    on public.posts for select to authenticated
    using (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Private contact messages are visible and manageable only to administrators.
-- New public submissions must pass through the validated server action, which
-- uses the server-only SUPABASE_SECRET_KEY API key. PostgreSQL's `service_role`
-- below is a database role grant, not the deprecated JWT API key. A leftover permissive INSERT policy
-- cannot authorize clients after the table privilege is revoked.
alter table public.contact_messages enable row level security;
grant select, delete on table public.contact_messages to authenticated;
grant update (status) on table public.contact_messages to authenticated;
grant insert on table public.contact_messages to service_role;

drop policy if exists contact_messages_admin_select on public.contact_messages;
create policy contact_messages_admin_select
    on public.contact_messages for select to authenticated
    using (public.has_role(auth.uid(), 'admin'::public.app_role));

drop policy if exists contact_messages_admin_update on public.contact_messages;
create policy contact_messages_admin_update
    on public.contact_messages for update to authenticated
    using (public.has_role(auth.uid(), 'admin'::public.app_role))
    with check (public.has_role(auth.uid(), 'admin'::public.app_role));

drop policy if exists contact_messages_admin_delete on public.contact_messages;
create policy contact_messages_admin_delete
    on public.contact_messages for delete to authenticated
    using (public.has_role(auth.uid(), 'admin'::public.app_role));

commit;
