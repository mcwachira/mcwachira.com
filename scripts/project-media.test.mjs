import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loader } from './test-loader.mjs';

const originalSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://portfolio-test.supabase.co';

function fakeClient({ projects = [], queryError = null } = {}) {
  const uploads = [];
  const removals = [];
  return {
    uploads,
    removals,
    from: table => {
      assert.equal(table, 'projects');
      return { select: async () => ({ data: projects, error: queryError }) };
    },
    storage: { from: bucket => {
      assert.equal(bucket, 'project-media');
      return {
        upload: async (path, bytes, options) => { uploads.push({ path, bytes, options }); return { error: null }; },
        getPublicUrl: path => ({ data: { publicUrl: `https://portfolio-test.supabase.co/storage/v1/object/public/project-media/${path}` } }),
        remove: async paths => { removals.push(...paths); return { error: null }; },
      };
    } },
  };
}

test('project cover uploads validate slug, size, MIME and file signature before storage', async () => {
  const client = fakeClient();
  const api = loader({ '@/integrations/supabase/admin': { getAdminClient: async () => client } })('src/lib/projects.actions.ts');
  const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1]);
  const file = new File([bytes], 'cover.png', { type: 'image/png' });
  const result = await api.uploadProjectMedia('sample-project', file);
  assert.match(result.path, /^projects\/sample-project\/[a-f0-9-]+\.png$/);
  assert.equal(client.uploads.length, 1);
  assert.equal(client.uploads[0].options.contentType, 'image/png');
  assert.equal(client.uploads[0].options.upsert, false);
  await assert.rejects(api.uploadProjectMedia('../invalid', file), /valid project slug/);
  await assert.rejects(api.uploadProjectMedia('sample-project', new File(['not png'], 'fake.png', { type: 'image/png' })), /contents do not match/);
  assert.equal(client.uploads.length, 1);
});

test('project media deletion is denied while any project JSON still references the URL', async () => {
  const url = 'https://portfolio-test.supabase.co/storage/v1/object/public/project-media/projects/sample-project/12345678-abcd-4321-abcd-123456789abc.png';
  const client = fakeClient({ projects: [{ slug: 'sample-project', data: { images: [{ src: url, alt: 'Preview' }] } }] });
  const api = loader({ '@/integrations/supabase/admin': { getAdminClient: async () => client } })('src/lib/projects.actions.ts');
  await assert.rejects(api.deleteProjectMedia(url), /still used by a project/);
  assert.deepEqual(client.removals, []);
});

test('project media deletion fails closed if reference lookup fails and removes an unused owned URL', async () => {
  const url = 'https://portfolio-test.supabase.co/storage/v1/object/public/project-media/projects/sample-project/12345678-abcd-4321-abcd-123456789abc.png';
  const blocked = fakeClient({ queryError: { message: 'denied' } });
  const blockedApi = loader({ '@/integrations/supabase/admin': { getAdminClient: async () => blocked } })('src/lib/projects.actions.ts');
  await assert.rejects(blockedApi.deleteProjectMedia(url), /not deleted/);
  assert.deepEqual(blocked.removals, []);
  const client = fakeClient();
  const api = loader({ '@/integrations/supabase/admin': { getAdminClient: async () => client } })('src/lib/projects.actions.ts');
  await api.deleteProjectMedia(url);
  assert.deepEqual(client.removals, ['projects/sample-project/12345678-abcd-4321-abcd-123456789abc.png']);
});

test('engineering project media permits same-project public storage URLs and validates gallery alt text', () => {
  const schema = loader()('src/lib/project-data.ts').engineeringDataSchema;
  const url = 'https://portfolio-test.supabase.co/storage/v1/object/public/project-media/projects/sample-project/12345678-abcd-4321-abcd-123456789abc.png';
  assert.equal(schema.parse({ image: url, imageAlt: 'Project cover' }).image, url);
  assert.equal(schema.parse({ images: [{ src: url, alt: 'Gallery image' }] }).images.length, 1);
  assert.throws(() => schema.parse({ images: [{ src: url, alt: '' }] }));
  assert.throws(() => schema.parse({ image: url.replace('portfolio-test', 'other-project'), imageAlt: 'Cover' }));
});

test('project media migration is non-destructive for existing buckets and limits writes to administrators', () => {
  const sql = readFileSync('supabase/migrations/202612270003_project_media_storage.sql', 'utf8');
  assert.match(sql, /on conflict \(id\) do nothing/i);
  assert.match(sql, /current_bucket\.public is distinct from true/i);
  assert.match(sql, /current_bucket\.file_size_limit is distinct from 5242880/i);
  assert.match(sql, /drop policy if exists "Project media insert by administrators"/i);
  assert.match(sql, /bucket_id = 'project-media'[\s\S]*public\.has_role\(auth\.uid\(\), 'admin'::public\.app_role\)/i);
  assert.doesNotMatch(sql, /to anon[\s\S]*for (?:insert|update|delete)/i);
});

test.after(() => {
  if (originalSupabaseUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  else process.env.NEXT_PUBLIC_SUPABASE_URL = originalSupabaseUrl;
});
