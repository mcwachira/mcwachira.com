import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loader } from './test-loader.mjs';

const core = loader()('src/lib/seo/indexnow-core.ts');

test('IndexNow accepts only a spec-sized public key', () => {
  assert.equal(core.isIndexNowKey('abcdefgh'), true);
  assert.equal(core.isIndexNowKey('short'), false);
  assert.equal(core.isIndexNowKey('bad/key/123'), false);
});

test('IndexNow canonical URL validation deduplicates and excludes private or foreign URLs', () => {
  assert.deepEqual(core.normalizeIndexNowUrls([
    '/writing/example-post',
    'https://www.mcwachira.com/writing/example-post',
    '/admin', '/api/contact', '/writing/draft?preview=1',
    'https://example.com/writing/other', 'javascript:alert(1)',
  ]), ['https://www.mcwachira.com/writing/example-post']);
});

test('IndexNow notifications are disabled by default and failures are non-fatal', () => {
  const source = readFileSync('src/lib/seo/indexnow.ts', 'utf8');
  assert.match(source, /INDEXNOW_ENABLED !== "true"/);
  assert.match(source, /reason: "upstream-failure"/);
  assert.match(source, /catch \{/);
});

test('IndexNow posts only validated public URLs and treats non-200 responses as submission failures', async () => {
  const originalEnabled = process.env.INDEXNOW_ENABLED;
  const originalKey = process.env.INDEXNOW_KEY;
  const originalFetch = globalThis.fetch;
  const requests = [];
  process.env.INDEXNOW_ENABLED = 'true';
  process.env.INDEXNOW_KEY = 'public-test-key-1234';
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return new Response('', { status: 200 });
  };
  try {
    const notify = loader({ './indexnow-core': core })('src/lib/seo/indexnow.ts').notifyIndexNow;
    assert.deepEqual(await notify(['/writing/good-article', '/admin']), { submitted: true });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, 'https://api.indexnow.org/indexnow');
    assert.deepEqual(JSON.parse(requests[0].options.body).urlList, ['https://www.mcwachira.com/writing/good-article']);

    globalThis.fetch = async () => new Response('', { status: 202 });
    assert.deepEqual(await notify(['/work/known-project']), { submitted: true, validationPending: true });
    globalThis.fetch = async () => new Response('', { status: 429 });
    assert.deepEqual(await notify(['/work/known-project']), { submitted: false, reason: 'upstream-failure' });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalEnabled === undefined) delete process.env.INDEXNOW_ENABLED; else process.env.INDEXNOW_ENABLED = originalEnabled;
    if (originalKey === undefined) delete process.env.INDEXNOW_KEY; else process.env.INDEXNOW_KEY = originalKey;
  }
});

test('IndexNow key endpoint exposes only an enabled, valid public verification key', () => {
  const source = readFileSync('src/app/indexnow-key.txt/route.ts', 'utf8');
  assert.match(source, /INDEXNOW_ENABLED === "true"/);
  assert.match(source, /status: 404/);
  assert.match(source, /text\/plain/);
});

test('GitHub article mutations notify published URLs only after the write succeeds', async () => {
  const calls = [];
  const load = loader({
    '@/lib/writing/admin': {
      saveWritingPost: async () => ({ slug: 'new-slug', previousSlug: 'old-slug', wasPublished: true, sha: 'revision', changed: true }),
      deleteWritingPost: async () => ({ slug: 'new-slug', wasPublished: true }),
    },
    '@/lib/seo/indexnow': { notifyIndexNow: async (urls) => { calls.push(urls); return { submitted: true }; } },
  });
  const actions = load('src/app/admin/posts/actions.ts');
  const result = await actions.savePost({ published: true });
  assert.deepEqual(calls[0], ['/writing/old-slug', '/writing/new-slug']);
  assert.equal(result.indexNow.submitted, true);
  await actions.deletePost({ id: 'new-slug', expectedSha: 'revision' });
  assert.deepEqual(calls[1], ['/writing/new-slug']);
});
