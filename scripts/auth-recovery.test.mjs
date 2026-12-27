import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loader } from './test-loader.mjs';

const recovery = loader()('src/app/auth/recovery.ts');

test('password recovery callback uses the same origin and reset route', () => {
  const redirect = new URL(recovery.getPasswordRecoveryRedirectUrl('https://portfolio.example'));
  assert.equal(redirect.origin, 'https://portfolio.example');
  assert.equal(redirect.pathname, '/auth/callback');
  assert.equal(redirect.searchParams.get('next'), '/auth/reset-password');
});

test('auth callback accepts only password reset or an exact inbox message destination', () => {
  assert.equal(recovery.getAuthCallbackDestination('/auth/reset-password'), '/auth/reset-password');
  const messageId = '11111111-1111-4111-a111-111111111111';
  assert.equal(recovery.getAdminReturnDestination(`/admin/messages?message=${messageId}`), `/admin/messages?message=${messageId}`);
  assert.equal(recovery.getAuthCallbackDestination(`/admin/messages?message=${messageId}`), `/admin/messages?message=${messageId}`);
  assert.equal(recovery.getAuthCallbackDestination(null), '/admin');
  assert.equal(recovery.getAuthCallbackDestination('/admin/messages?message=not-an-id'), '/admin');
  assert.equal(recovery.getAuthCallbackDestination('https://evil.example'), '/admin');
  assert.equal(recovery.getAuthCallbackDestination('//evil.example'), '/admin');
  assert.equal(recovery.getAuthCallbackDestination('/admin/../auth/reset-password'), '/admin');
});

test('admin email links preserve the exact protected inbox destination through anonymous sign-in', async () => {
  const oldEnv = Object.fromEntries(['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'].map(key => [key, process.env[key]]));
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://supabase.example.test';
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'fixture-key';
  const nextResponse = {
    next: () => ({ headers: { set() {} } }),
    redirect: url => ({ url: String(url), headers: { set() {} } }),
  };
  const { proxy } = loader({
    '@supabase/ssr': { createServerClient: () => ({ auth: { getClaims: async () => ({ data: { claims: null } }) } }) },
    'next/server': { NextResponse: nextResponse },
  })('src/proxy.ts');
  const request = {
    url: 'https://portfolio.example/admin/messages?message=11111111-1111-4111-a111-111111111111',
    nextUrl: { pathname: '/admin/messages', search: '?message=11111111-1111-4111-a111-111111111111' },
    cookies: { getAll: () => [] },
  };
  try {
    const response = await proxy(request);
    const redirect = new URL(response.url);
    assert.equal(redirect.pathname, '/auth');
    assert.equal(redirect.searchParams.get('next'), '/admin/messages?message=11111111-1111-4111-a111-111111111111');
  } finally {
    for (const [key, value] of Object.entries(oldEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('admin sign-in does not expose self-registration', () => {
  const source = readFileSync(new URL('../src/app/auth/auth-form.tsx', import.meta.url), 'utf8');
  assert.match(source, /signInWithPassword/);
  assert.doesNotMatch(source, /auth\.signUp|Create account|First time\?/);
  assert.match(source, /Administrator accounts are provisioned by the site owner/);
});

test('admin guard fails closed when role verification is unavailable', async () => {
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'ordinary-user' } }, error: null }) },
    rpc: async () => ({ data: true, error: { message: 'role function unavailable' } }),
  };
  const { getAdminClient } = loader({ './server': { createClient: async () => client } })('src/integrations/supabase/admin.ts');
  await assert.rejects(getAdminClient(), /Administrator access required/);
});

test('admin guard rejects an authenticated ordinary user', async () => {
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'ordinary-user' } }, error: null }) },
    rpc: async () => ({ data: false, error: null }),
  };
  const { getAdminClient } = loader({ './server': { createClient: async () => client } })('src/integrations/supabase/admin.ts');
  await assert.rejects(getAdminClient(), /Administrator access required/);
});

test('admin guard rejects an anonymous request before role lookup', async () => {
  let roleLookupCalled = false;
  const client = {
    auth: { getUser: async () => ({ data: { user: null }, error: null }) },
    rpc: async () => {
      roleLookupCalled = true;
      return { data: false, error: null };
    },
  };
  const { getAdminClient } = loader({ './server': { createClient: async () => client } })('src/integrations/supabase/admin.ts');
  await assert.rejects(getAdminClient(), /Authentication required/);
  assert.equal(roleLookupCalled, false);
});

test('authorization foundation matches the generated role and RPC contract', () => {
  const sql = readFileSync(new URL('../supabase/migrations/202612270000_admin_authorization_foundation.sql', import.meta.url), 'utf8');
  assert.match(sql, /create type public\.app_role as enum\s*\('admin',\s*'user'\)/i);
  assert.match(sql, /create table if not exists public\.user_roles\s*\([\s\S]*?id uuid primary key default gen_random_uuid\(\)[\s\S]*?user_id uuid not null references auth\.users\s*\(id\) on delete cascade[\s\S]*?role public\.app_role not null[\s\S]*?unique\s*\(user_id, role\)/i);
  assert.match(sql, /create or replace function public\.has_role\(_user_id uuid, _role public\.app_role\)/i);
  assert.match(sql, /security definer\s+set search_path = ''\s+set row_security = off/i);
  assert.match(sql, /coalesce\(auth\.uid\(\) = _user_id, false\)/i);
  assert.match(sql, /revoke all on function public\.has_role\(uuid, public\.app_role\) from public, anon, authenticated/i);
  assert.match(sql, /grant execute on function public\.has_role\(uuid, public\.app_role\) to authenticated/i);
  assert.match(sql, /alter table public\.user_roles enable row level security/i);
  assert.match(sql, /grant select on table public\.user_roles to authenticated/i);
  assert.doesNotMatch(sql, /grant\s+(?:insert|update|delete|all)[\s\S]{0,100}on table public\.user_roles to (?:public|anon|authenticated)/i);
});

test('authorization foundation gives administrator-only table access and hardens public contact inserts', () => {
  const sql = readFileSync(new URL('../supabase/migrations/202612270000_admin_authorization_foundation.sql', import.meta.url), 'utf8');
  const resetBlock = sql.slice(sql.indexOf('revoke all privileges on table'), sql.indexOf('alter table public.projects enable row level security'));
  for (const table of ['projects', 'experiences', 'skills', 'site_settings', 'posts', 'contact_messages']) {
    assert.match(resetBlock, new RegExp(`public\\.${table}\\b`, 'i'));
  }
  assert.match(resetBlock, /from public, anon, authenticated/i);
  assert.match(sql, /revoke all privileges \(%s\) on table public\.%I from public, anon, authenticated/i);
  for (const table of ['projects', 'experiences', 'skills', 'site_settings']) {
    assert.match(sql, new RegExp(`create policy ${table}_admin_manage[\\s\\S]*on public\\.${table} for all to authenticated[\\s\\S]*public\\.has_role\\(auth\\.uid\\(\\), 'admin'::public\\.app_role\\)`, 'i'));
  }
  assert.match(sql, /create policy posts_admin_select[\s\S]*on public\.posts for select to authenticated[\s\S]*public\.has_role\(auth\.uid\(\), 'admin'::public\.app_role\)/i);
  assert.match(sql, /create policy contact_messages_admin_select[\s\S]*on public\.contact_messages for select to authenticated[\s\S]*public\.has_role\(auth\.uid\(\), 'admin'::public\.app_role\)/i);
  assert.match(sql, /grant select on table public\.projects to anon, authenticated/i);
  assert.match(sql, /create policy site_settings_public_site_read[\s\S]*on public\.site_settings for select to anon, authenticated[\s\S]*using \(key = 'site'\)/i);
  assert.match(sql, /grant select, delete on table public\.contact_messages to authenticated/i);
  assert.match(sql, /grant update \(status\) on table public\.contact_messages to authenticated/i);
  assert.match(sql, /grant insert on table public\.contact_messages to service_role/i);
  assert.doesNotMatch(sql, /grant\s+(?:truncate|references|trigger|all)[\s\S]{0,100}to\s+(?:public|anon|authenticated)/i);
  assert.doesNotMatch(sql, /create policy[^;]*on public\.contact_messages for insert to (?:anon|authenticated)/i);
});

test('dependent migrations keep client grants limited to administrator workflows', () => {
  const replies = readFileSync(new URL('../supabase/migrations/202612270001_contact_message_replies.sql', import.meta.url), 'utf8');
  assert.match(replies, /revoke all privileges \(%s\) on table public\.contact_message_replies from public, anon, authenticated/i);
  assert.match(replies, /grant insert \(contact_message_id, idempotency_key, sent_by, recipient, subject, body, status\)[\s\S]*to authenticated/i);
  assert.match(replies, /create policy contact_message_replies_admin_insert[\s\S]*public\.has_role\(auth\.uid\(\), 'admin'::public\.app_role\)/i);

  const analytics = readFileSync(new URL('../supabase/migrations/202612270002_analytics_events.sql', import.meta.url), 'utf8');
  assert.match(analytics, /revoke all on table public\.analytics_events from public, anon, authenticated/i);
  assert.match(analytics, /revoke all privileges \(%s\) on table public\.analytics_events from public, anon, authenticated/i);
  assert.doesNotMatch(analytics, /grant insert[^;]*\b(?:anon|authenticated)\b/i);

  const storage = readFileSync(new URL('../supabase/migrations/202612270003_project_media_storage.sql', import.meta.url), 'utf8');
  assert.match(storage, /for insert to authenticated[\s\S]*public\.has_role\(auth\.uid\(\), 'admin'::public\.app_role\)/i);
  assert.match(storage, /for update to authenticated[\s\S]*public\.has_role\(auth\.uid\(\), 'admin'::public\.app_role\)/i);
  assert.match(storage, /for delete to authenticated[\s\S]*public\.has_role\(auth\.uid\(\), 'admin'::public\.app_role\)/i);

  const resend = readFileSync(new URL('../supabase/migrations/202612270004_resend_message_lifecycle.sql', import.meta.url), 'utf8');
  assert.match(resend, /revoke all privileges \(%s\) on table public\.contact_message_replies from public, anon, authenticated/i);
  assert.match(resend, /revoke all privileges \(%s\) on table public\.resend_webhook_events from public, anon, authenticated/i);
  assert.match(resend, /revoke all privileges \(%s\) on table public\.contact_message_inbound_replies from public, anon, authenticated/i);
  assert.match(resend, /revoke all on table public\.resend_webhook_events from public, anon, authenticated/i);
  assert.doesNotMatch(resend, /grant select on table public\.resend_webhook_events to authenticated/i);
  assert.doesNotMatch(resend, /create policy resend_webhook_events_admin_read/i);
  assert.match(resend, /grant insert on table public\.resend_webhook_events to service_role/i);
  assert.match(resend, /grant update \(status, provider_message_id, failure_code, accepted_at\)\s+on table public\.contact_message_replies to authenticated/i);
  assert.doesNotMatch(resend, /grant update \([^)]*provider_message_header_id[^)]*\)\s+on table public\.contact_message_replies to authenticated/i);
});

test('authorization verification reports truncate and effective column-insert privileges', () => {
  const sql = readFileSync(new URL('../supabase/verification/202612270000_admin_authorization_verification.sql', import.meta.url), 'utf8');
  assert.match(sql, /has_table_privilege\(role_name, object_name, 'TRUNCATE'\) as can_truncate/i);
  assert.match(sql, /has_column_privilege\(checks\.role_name, c\.oid, a\.attname, 'INSERT'\) as can_insert_column/i);
  assert.match(sql, /aclexplode\(a\.attacl\)/i);
  assert.match(sql, /aclexplode\(coalesce\(c\.relacl, acldefault\('r', c\.relowner\)\)\)/i);
});

test('pending migrations depend on the authorization foundation and remain ordered', () => {
  const foundation = 'supabase/migrations/202612270000_admin_authorization_foundation.sql';
  const expected = [
    'supabase/migrations/202612270001_contact_message_replies.sql',
    'supabase/migrations/202612270002_analytics_events.sql',
    'supabase/migrations/202612270003_project_media_storage.sql',
    'supabase/migrations/202612270004_resend_message_lifecycle.sql',
  ];
  assert.ok(readFileSync(new URL(`../${foundation}`, import.meta.url), 'utf8').includes('commit;'));
  for (const file of expected) {
    const sql = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.match(sql, /public\.has_role\(auth\.uid\(\), 'admin'::public\.app_role\)/i, `${file} depends on the app_role and has_role foundation`);
  }
});
