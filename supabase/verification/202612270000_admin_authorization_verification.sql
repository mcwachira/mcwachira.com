-- READ ONLY diagnostics for the authorization foundation and dependent
-- 202612270001-004 migrations. This file contains SELECT statements only.

-- PREFLIGHT 1: expected pre-existing public tables.
select expected.table_name,
       to_regclass(format('public.%I', expected.table_name)) is not null as is_present
from (values
    ('projects'), ('contact_messages'), ('experiences'), ('skills'),
    ('site_settings'), ('posts')
) as expected(table_name)
order by expected.table_name;

-- PREFLIGHT 2: inspect existing authorization objects before applying 000.
select n.nspname as schema_name, t.typname as type_name,
       array_agg(e.enumlabel order by e.enumsortorder) as enum_values
from pg_type t
join pg_namespace n on n.oid = t.typnamespace
left join pg_enum e on e.enumtypid = t.oid
where n.nspname = 'public' and t.typname = 'app_role'
group by n.nspname, t.typname;

select p.oid::regprocedure as function_signature,
       p.proargnames as argument_names,
       p.prosecdef as security_definer,
       p.proconfig as function_settings,
       pg_get_userbyid(p.proowner) as function_owner,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'has_role';

-- PREFLIGHT 3: inspect current RLS and policies. Existing public policies must
-- be preserved; investigate any policy that grants broader access than noted.
select c.relname as table_name, c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced, p.policyname, p.permissive,
       p.roles, p.cmd, p.qual, p.with_check
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policies p on p.schemaname = n.nspname and p.tablename = c.relname
where n.nspname = 'public'
  and c.relname in ('projects','contact_messages','experiences','skills','site_settings','posts')
order by c.relname, p.policyname;

-- PREFLIGHT 4: confirm current role assignments and inspect the existing user
-- role-table shape if one is already present. No rows are changed.
select to_regclass('public.user_roles') as user_roles_table;
select column_name, data_type, udt_schema, udt_name, is_nullable, column_default
from information_schema.columns
where table_schema = 'public' and table_name = 'user_roles'
order by ordinal_position;
select conname, contype, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = to_regclass('public.user_roles')
order by conname;

-- PREFLIGHT 5: determine whether the historical optional posts metadata is
-- already present. This migration is not required by the GitHub Writing UI.
select expected.column_name, c.data_type, c.udt_name, c.is_nullable, c.column_default,
       c.column_name is not null as present
from (values ('tags'), ('featured')) as expected(column_name)
left join information_schema.columns c
  on c.table_schema = 'public' and c.table_name = 'posts'
 and c.column_name = expected.column_name
order by expected.column_name;

-- POST-MIGRATION 1: app_role, role-table columns, FK/unique constraints and
-- has_role function contract/security configuration.
select e.enumlabel
from pg_type t
join pg_namespace n on n.oid = t.typnamespace
join pg_enum e on e.enumtypid = t.oid
where n.nspname = 'public' and t.typname = 'app_role'
order by e.enumsortorder;

select column_name, data_type, udt_schema, udt_name, is_nullable, column_default
from information_schema.columns
where table_schema = 'public' and table_name = 'user_roles'
order by ordinal_position;
select conname, contype, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.user_roles'::regclass
order by conname;
select p.oid::regprocedure as function_signature,
       p.proargnames as argument_names,
       p.prosecdef as security_definer,
       p.proconfig as function_settings,
       pg_get_userbyid(p.proowner) as function_owner,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'has_role';

-- POST-MIGRATION 2: table RLS and policy inventory. Expected: public policies
-- still filter public content; named *_admin_* policies call public.has_role.
select c.relname as table_name, c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced, p.policyname, p.permissive,
       p.roles, p.cmd, p.qual, p.with_check
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policies p on p.schemaname = n.nspname and p.tablename = c.relname
where n.nspname = 'public'
  and c.relname in (
      'user_roles','projects','contact_messages','experiences','skills',
      'site_settings','posts','contact_message_replies','analytics_events',
      'resend_webhook_events','contact_message_inbound_replies'
  )
order by c.relname, p.policyname;

-- POST-MIGRATION 3: effective table privileges. Expected: anonymous content
-- SELECT remains available; admin writes rely on RLS; anon/authenticated have
-- no TRUNCATE, REFERENCES, or TRIGGER privilege; direct contact and analytics
-- inserts and role-table mutations remain unavailable.
select object_name, role_name,
       has_table_privilege(role_name, object_name, 'SELECT') as can_select,
       has_table_privilege(role_name, object_name, 'INSERT') as can_insert,
       has_table_privilege(role_name, object_name, 'UPDATE') as can_update,
       has_table_privilege(role_name, object_name, 'DELETE') as can_delete,
       has_table_privilege(role_name, object_name, 'TRUNCATE') as can_truncate,
       has_table_privilege(role_name, object_name, 'REFERENCES') as can_reference,
       has_table_privilege(role_name, object_name, 'TRIGGER') as can_create_trigger
from (values
    ('public.projects','anon'), ('public.projects','authenticated'),
    ('public.experiences','anon'), ('public.experiences','authenticated'),
    ('public.skills','anon'), ('public.skills','authenticated'),
    ('public.site_settings','anon'), ('public.site_settings','authenticated'),
    ('public.posts','anon'), ('public.posts','authenticated'),
    ('public.contact_messages','anon'), ('public.contact_messages','authenticated'),
    ('public.contact_messages','service_role'),
    ('public.user_roles','anon'), ('public.user_roles','authenticated'),
    ('public.analytics_events','anon'), ('public.analytics_events','authenticated'),
    ('public.analytics_events','service_role'),
    ('public.contact_message_replies','anon'), ('public.contact_message_replies','authenticated'),
    ('public.contact_message_inbound_replies','anon'), ('public.contact_message_inbound_replies','authenticated'),
    ('public.resend_webhook_events','anon'), ('public.resend_webhook_events','authenticated')
) as checks(object_name, role_name)
order by object_name, role_name;

-- Direct table ACL inventory for PUBLIC, anon and authenticated. Expected:
-- no TRUNCATE, REFERENCES or TRIGGER grant remains; anon/authenticated retain
-- only the SELECT and admin-gated data privileges documented above.
select c.oid::regclass as object_name,
       case when acl.grantee = 0 then 'PUBLIC' else pg_get_userbyid(acl.grantee) end as grantee,
       acl.privilege_type, acl.is_grantable
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) as acl
where n.nspname = 'public'
  and c.relkind in ('r', 'p')
  and c.relname in (
      'projects','experiences','skills','site_settings','posts','contact_messages',
      'user_roles','contact_message_replies','analytics_events',
      'resend_webhook_events','contact_message_inbound_replies'
  )
  and acl.grantee in (
      0::oid,
      (select oid from pg_roles where rolname = 'anon'),
      (select oid from pg_roles where rolname = 'authenticated')
  )
order by c.relname, grantee, acl.privilege_type;

-- POST-MIGRATION 4: effective INSERT privilege on every current column.
-- Admin-managed tables intentionally report INSERT for the authenticated DB
-- role, but their RLS policies must call has_role(..., 'admin'); ordinary
-- authenticated users therefore cannot insert rows. contact_messages,
-- analytics_events and user_roles must report false for both client roles.
select c.oid::regclass as object_name, a.attname as column_name,
       checks.role_name,
       has_column_privilege(checks.role_name, c.oid, a.attname, 'INSERT') as can_insert_column
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
cross join (values ('anon'), ('authenticated')) as checks(role_name)
where n.nspname = 'public'
  and c.relname in (
      'projects','experiences','skills','site_settings','posts','contact_messages',
      'user_roles','contact_message_replies','analytics_events',
      'resend_webhook_events','contact_message_inbound_replies'
  )
order by c.relname, a.attnum, checks.role_name;

-- POST-MIGRATION 5: explicit column ACL inventory, distinct from effective
-- access inherited from a table-level grant. Expected: no explicit column
-- grants to PUBLIC, anon or authenticated on the six core tables. Reply-table
-- INSERT/UPDATE column grants are intentionally visible; service_role's
-- notification lifecycle column grants are also retained for backend use.
select c.oid::regclass as object_name, a.attname as column_name,
       case when acl.grantee = 0 then 'PUBLIC' else pg_get_userbyid(acl.grantee) end as grantee,
       acl.privilege_type, acl.is_grantable
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
cross join lateral aclexplode(a.attacl) as acl
where n.nspname = 'public'
  and c.relname in (
      'projects','experiences','skills','site_settings','posts','contact_messages',
      'contact_message_replies','analytics_events','resend_webhook_events',
      'contact_message_inbound_replies'
  )
  and acl.grantee in (
      0::oid,
      (select oid from pg_roles where rolname = 'anon'),
      (select oid from pg_roles where rolname = 'authenticated'),
      (select oid from pg_roles where rolname = 'service_role')
  )
order by c.relname, a.attnum, grantee, acl.privilege_type;

-- POST-MIGRATION 6: confirm the explicitly required contact-message status
-- UPDATE remains available to authenticated clients only at that column.
select role_name, object_name, column_name, privilege,
       has_column_privilege(role_name, object_name, column_name, privilege) as allowed
from (values
    ('authenticated','public.contact_messages','status','UPDATE'),
    ('authenticated','public.contact_message_replies','status','UPDATE'),
    ('authenticated','public.contact_message_replies','provider_message_id','UPDATE'),
    ('authenticated','public.contact_message_replies','failure_code','UPDATE'),
    ('authenticated','public.contact_message_replies','accepted_at','UPDATE'),
    ('authenticated','public.contact_message_replies','provider_message_header_id','UPDATE'),
    ('service_role','public.contact_messages','notification_status','UPDATE'),
    ('service_role','public.contact_messages','notification_provider_id','UPDATE'),
    ('service_role','public.contact_messages','notification_failure_code','UPDATE'),
    ('service_role','public.contact_message_replies','provider_message_header_id','UPDATE')
) as checks(role_name, object_name, column_name, privilege)
order by role_name, column_name;

-- POST-MIGRATION 7: required additive tables and Storage bucket presence.
select expected.object_name,
       to_regclass(expected.object_name) is not null as is_present
from (values
    ('public.contact_message_replies'), ('public.analytics_events'),
    ('public.resend_webhook_events'), ('public.contact_message_inbound_replies')
) as expected(object_name)
order by expected.object_name;
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'project-media';

