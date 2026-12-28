import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { loader } from './test-loader.mjs';

const keys = ['WRITING_REPO_OWNER', 'WRITING_REPO_NAME', 'WRITING_REPO_BRANCH', 'GITHUB_TOKEN'];
const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
function configure() {
  process.env.WRITING_REPO_OWNER = 'writer';
  process.env.WRITING_REPO_NAME = 'articles';
  process.env.WRITING_REPO_BRANCH = 'content';
  process.env.GITHUB_TOKEN = 'fixture-token';
}
function restore() {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
}
function response(status, body, headers = {}) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers });
}
function content(path, sha, markdown) {
  return { path, sha, encoding: 'base64', content: Buffer.from(markdown).toString('base64') };
}
const draft = `---\ntitle: Draft title\nslug: draft-title\ndescription: A draft\ndate: 2026-12-01\ntags: [one]\npublished: false\n---\n\nDraft body.`;
const published = `---\ntitle: Published title\nslug: published-title\ndescription: An article\ndate: 2026-12-02\ntags: [two]\npublished: true\n---\n\nArticle body.`;

test('GitHub admin list includes published and draft MD/MDX with their current SHA', async () => {
  configure();
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    const value = String(url);
    if (value.includes('/contents/posts?')) return response(200, [
      { name: 'draft-title.md', path: 'posts/draft-title.md', sha: 'sha-draft', type: 'file' },
      { name: 'published-title.mdx', path: 'posts/published-title.mdx', sha: 'sha-published', type: 'file' },
    ]);
    if (value.includes('/contents/posts/draft-title.md?')) return response(200, content('posts/draft-title.md', 'sha-draft', draft));
    if (value.includes('/contents/posts/published-title.mdx?')) return response(200, content('posts/published-title.mdx', 'sha-published', published));
    return response(404, {});
  };
  try {
    const api = loader({ '@/integrations/supabase/admin': { getAdminClient: async () => ({}) } })('src/lib/writing/admin.ts');
    const posts = await api.listWritingPosts();
    assert.deepEqual(posts.map(post => [post.slug, post.frontmatter.published, post.format, post.sha]), [
      ['published-title', true, 'mdx', 'sha-published'],
      ['draft-title', false, 'markdown', 'sha-draft'],
    ]);
  } finally { globalThis.fetch = oldFetch; restore(); }
});

test('GitHub article update uses current SHA, configured branch, and meaningful commit', async () => {
  configure();
  const oldFetch = globalThis.fetch;
  let put;
  globalThis.fetch = async (url, init = {}) => {
    const value = String(url);
    if (value.includes('/contents/posts?')) return response(200, [{ name: 'draft-title.md', path: 'posts/draft-title.md', sha: 'sha-current', type: 'file' }]);
    if (value.includes('/contents/posts/draft-title.md?')) return response(200, content('posts/draft-title.md', 'sha-current', draft.replace('published: false', 'published: false\nlayout: legacy-layout')));
    if (init.method === 'PUT') { put = { url: value, payload: JSON.parse(init.body) }; return response(200, { content: { sha: 'sha-next' }, commit: { sha: 'commit-next', html_url: 'https://github.example/commit/commit-next' } }); }
    return response(404, {});
  };
  try {
    const api = loader({ '@/integrations/supabase/admin': { getAdminClient: async () => ({}) } })('src/lib/writing/admin.ts');
    const result = await api.saveWritingPost({
      id: 'draft-title', expectedSha: 'sha-current', title: 'Updated title', slug: 'updated-title',
      description: 'Updated description', date: '2026-12-03', updatedAt: '', tags: ['fresh'],
      published: true, coverImage: '', category: 'Engineering', readTime: '', seoTitle: '',
      seoDescription: '', body: 'Updated body', format: 'markdown',
    });
    assert.deepEqual(result, { slug: 'updated-title', previousSlug: 'draft-title', wasPublished: false, sha: 'sha-next', changed: true, commitSha: 'commit-next', commitUrl: 'https://github.example/commit/commit-next' });
    assert.equal(put.payload.sha, 'sha-current');
    assert.equal(put.payload.branch, 'content');
    assert.equal(put.payload.message, 'content(posts): update updated-title');
    const markdown = Buffer.from(put.payload.content, 'base64').toString('utf8');
    assert.match(markdown, /published: true/);
    assert.match(markdown, /slug: updated-title/);
    assert.match(markdown, /layout: legacy-layout/);
  } finally { globalThis.fetch = oldFetch; restore(); }
});

test('an existing article can be saved repeatedly using each returned file SHA', async () => {
  configure();
  const oldFetch = globalThis.fetch;
  let sha = 'sha-initial';
  let markdown = draft;
  let writes = 0;
  const writePayloads = [];
  globalThis.fetch = async (url, init = {}) => {
    const value = String(url);
    if (value.includes('/contents/posts?')) return response(200, [{ name: 'draft-title.md', path: 'posts/draft-title.md', sha, type: 'file' }]);
    if (value.includes('/contents/posts/draft-title.md?')) return response(200, content('posts/draft-title.md', sha, markdown));
    if (init.method === 'PUT') {
      const payload = JSON.parse(init.body);
      writePayloads.push(payload);
      assert.equal(payload.sha, sha, 'each update must use the current GitHub file SHA');
      assert.equal(payload.branch, 'content');
      writes += 1;
      sha = `sha-save-${writes}`;
      markdown = Buffer.from(payload.content, 'base64').toString('utf8');
      return response(200, { content: { sha }, commit: { sha: `commit-${writes}` } });
    }
    return response(404, {});
  };
  try {
    const api = loader({ '@/integrations/supabase/admin': { getAdminClient: async () => ({}) } })('src/lib/writing/admin.ts');
    let result = await api.saveWritingPost({
      id: 'draft-title', expectedSha: 'sha-initial', title: 'First edit', slug: 'draft-title',
      description: 'Description', date: '2026-12-03', updatedAt: '', tags: ['one'], published: false,
      coverImage: '', category: '', readTime: '', seoTitle: '', seoDescription: '', body: 'First edit body.', format: 'markdown',
    });
    assert.equal(result.sha, 'sha-save-1');
    assert.equal(result.commitSha, 'commit-1');
    result = await api.saveWritingPost({
      id: 'draft-title', expectedSha: result.sha, title: 'Second edit', slug: 'draft-title',
      description: 'Updated description', date: '2026-12-03', updatedAt: '', tags: ['two'], published: true,
      coverImage: '', category: 'Engineering', readTime: '', seoTitle: '', seoDescription: '', body: 'Second edit body.', format: 'markdown',
    });
    assert.equal(result.sha, 'sha-save-2');
    assert.equal(result.commitSha, 'commit-2');
    assert.equal(writes, 2, 'two edits update one existing GitHub file');
    result = await api.saveWritingPost({
      id: 'draft-title', expectedSha: result.sha, title: 'Second edit', slug: 'draft-title',
      description: 'Updated description', date: '2026-12-03', updatedAt: '', tags: ['two'], published: true,
      coverImage: '', category: 'Engineering', readTime: '', seoTitle: '', seoDescription: '', body: 'Second edit body.', format: 'markdown',
    });
    assert.equal(result.changed, false, 'an unchanged save skips the GitHub write');
    assert.equal(writes, 2);
    assert.match(markdown, /published: true/);
    assert.match(markdown, /Second edit body\./);
    assert.equal(writePayloads[0].message, 'content(posts): update draft-title');
    assert.equal(writePayloads[1].message, 'content(posts): update draft-title');
  } finally { globalThis.fetch = oldFetch; restore(); }
});

test('GitHub 422 write validation is not mislabeled as a SHA conflict', async () => {
  configure();
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async () => response(422, { message: 'Repository rule violation.' });
  try {
    const api = loader({ '@/integrations/supabase/admin': { getAdminClient: async () => ({}) } })('src/lib/writing/admin.ts');
    await assert.rejects(api.listWritingPosts(), (error) => error.code === 'UPSTREAM' && /repository rules/.test(error.message));
  } finally { globalThis.fetch = oldFetch; restore(); }
});

test('stale article revision is rejected before any write', async () => {
  configure();
  const oldFetch = globalThis.fetch;
  let writes = 0;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes('/contents/posts?')) return response(200, [{ name: 'draft-title.md', path: 'posts/draft-title.md', sha: 'sha-newer', type: 'file' }]);
    if (String(url).includes('/contents/posts/draft-title.md?')) return response(200, content('posts/draft-title.md', 'sha-newer', draft));
    if (init.method === 'PUT' || init.method === 'DELETE') writes += 1;
    return response(404, {});
  };
  try {
    const api = loader({ '@/integrations/supabase/admin': { getAdminClient: async () => ({}) } })('src/lib/writing/admin.ts');
    await assert.rejects(api.saveWritingPost({
      id: 'draft-title', expectedSha: 'sha-stale', title: 'Updated', slug: 'draft-title',
      description: 'Description', date: '2026-12-03', updatedAt: '', tags: [], published: false,
      coverImage: '', category: '', readTime: '', seoTitle: '', seoDescription: '', body: 'Body', format: 'markdown',
    }), /changed on GitHub/);
    assert.equal(writes, 0);
  } finally { globalThis.fetch = oldFetch; restore(); }
});

test('new article creation uses a validated posts path and configured branch', async () => {
  configure();
  const oldFetch = globalThis.fetch;
  let put;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes('/contents/posts?')) return response(200, []);
    if (init.method === 'PUT') { put = { url: String(url), payload: JSON.parse(init.body) }; return response(201, { content: { sha: 'created-sha' } }); }
    return response(404, {});
  };
  try {
    const api = loader({ '@/integrations/supabase/admin': { getAdminClient: async () => ({}) } })('src/lib/writing/admin.ts');
    const result = await api.saveWritingPost({ title: 'New article', slug: 'new-article', description: 'Description', date: '2026-12-20', updatedAt: '', tags: [], published: false, coverImage: '', category: '', readTime: '', seoTitle: '', seoDescription: '', body: 'Body', format: 'mdx' });
    assert.equal(result.sha, 'created-sha');
    assert.match(put.url, /contents\/posts\/new-article\.mdx$/);
    assert.equal(put.payload.branch, 'content');
    assert.equal(put.payload.sha, undefined);
    assert.equal(put.payload.message, 'content(posts): create new-article');
  } finally { globalThis.fetch = oldFetch; restore(); }
});

test('delete checks the current SHA and commits through the configured branch', async () => {
  configure();
  const oldFetch = globalThis.fetch;
  let deletion;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes('/contents/posts?')) return response(200, [{ name: 'draft-title.md', path: 'posts/draft-title.md', sha: 'sha-current', type: 'file' }]);
    if (String(url).includes('/contents/posts/draft-title.md?')) return response(200, content('posts/draft-title.md', 'sha-current', draft));
    if (init.method === 'DELETE') { deletion = { url: String(url), payload: JSON.parse(init.body) }; return response(200, { commit: { sha: 'commit-sha' } }); }
    return response(404, {});
  };
  try {
    const api = loader({ '@/integrations/supabase/admin': { getAdminClient: async () => ({}) } })('src/lib/writing/admin.ts');
    await api.deleteWritingPost({ slug: 'draft-title', expectedSha: 'sha-current' });
    assert.match(deletion.url, /contents\/posts\/draft-title\.md$/);
    assert.equal(deletion.payload.sha, 'sha-current');
    assert.equal(deletion.payload.branch, 'content');
    assert.equal(deletion.payload.message, 'content(posts): delete draft-title');
  } finally { globalThis.fetch = oldFetch; restore(); }
});

test('server actions invalidate the Writing index, sitemap and affected article routes after writes and deletes', async () => {
  const tags = [];
  const paths = [];
  const api = loader({
    '@/lib/writing/admin': {
      saveWritingPost: async () => ({ slug: 'new-slug', previousSlug: 'old-slug', sha: 'new-sha' }),
      deleteWritingPost: async () => ({ slug: 'old-slug' }),
    },
    'next/cache': { updateTag: tag => tags.push(tag), revalidatePath: path => paths.push(path) },
  })('src/app/admin/posts/actions.ts');
  assert.deepEqual(await api.savePost({}), { id: 'new-slug', previousId: 'old-slug', sha: 'new-sha', cacheInvalidated: true, indexNow: { submitted: false, reason: 'disabled' } });
  assert.deepEqual(tags, ['writing-articles']);
  assert.ok(paths.includes('/writing/old-slug'));
  assert.ok(paths.includes('/writing/new-slug'));
  assert.ok(paths.includes('/writing'));
  assert.ok(paths.includes('/sitemap.xml'));
  paths.length = 0;
  assert.deepEqual(await api.deletePost({ id: 'old-slug', expectedSha: 'old-sha' }), { ok: true, cacheInvalidated: true, indexNow: { submitted: false, reason: 'disabled' } });
  assert.ok(paths.includes('/sitemap.xml'));
  assert.ok(paths.includes('/writing/old-slug'));
});

test('GitHub success remains distinct when public cache invalidation fails', async () => {
  let indexNowCalls = 0;
  const api = loader({
    '@/lib/writing/admin': { saveWritingPost: async () => ({ slug: 'posted', previousSlug: 'posted', wasPublished: true, sha: 'file-sha', changed: true, commitSha: 'commit-sha' }) },
    '@/lib/seo/indexnow': { notifyIndexNow: async () => { indexNowCalls += 1; return { submitted: true }; } },
    'next/cache': { updateTag() { throw new Error('cache unavailable'); }, revalidatePath() {} },
  })('src/app/admin/posts/actions.ts');
  const result = await api.savePost({ published: false });
  assert.equal(result.id, 'posted');
  assert.equal(result.commitSha, 'commit-sha');
  assert.equal(result.cacheInvalidated, false);
  assert.equal(result.indexNow.reason, 'cache-not-invalidated');
  assert.equal(indexNowCalls, 0);
});

test('write configuration errors explain missing server-only GitHub token permissions', async () => {
  configure();
  const oldFetch = globalThis.fetch;
  delete process.env.GITHUB_TOKEN;
  globalThis.fetch = async () => { throw new Error('Unexpected network request'); };
  try {
    const api = loader({ '@/integrations/supabase/admin': { getAdminClient: async () => ({}) } })('src/lib/writing/admin.ts');
    await assert.rejects(api.saveWritingPost({
      title: 'Article', slug: 'article', description: 'Description', date: '2026-12-20', updatedAt: '', tags: [], published: false,
      coverImage: '', category: '', readTime: '', seoTitle: '', seoDescription: '', body: 'Body', format: 'markdown',
    }), /server-only GITHUB_TOKEN with Contents write permission/);
  } finally { globalThis.fetch = oldFetch; restore(); }
});
