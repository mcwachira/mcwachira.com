import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loader } from './test-loader.mjs';

// Only service/router/hooks are doubled. The editor handler, save/delete actions,
// project validation and slug-based editor page all execute their real code.
const initialProject = () => ({
  slug: 'original-project', title: 'Original project', kind: 'engineering',
  state: 'draft', featured: true, featured_order: 2, current_build: true,
  sort_order: 7, data: {
    no: '01', category: 'Automation', summary: 'Existing summary',
    technologies: ['TypeScript'], flow: ['Input', 'Output'],
    categories: ['Business Systems'], statusLabel: 'In development',
    provenance: 'Independent', github: 'https://example.test/repository',
    verification: 'verified', custom: { nested: 'Preserve this content' },
  },
});

function fixture({ rows = [initialProject()], writeError = null } = {}) {
  const records = new Map(rows.map(row => [row.slug, structuredClone(row)]));
  const mutations = [];
  const indexNow = [];
  const invalidations = { tags: [], paths: [] };
  function mutation(kind, payload, slug) {
    return { select: () => ({ single: async () => {
      mutations.push({ kind, slug, payload: structuredClone(payload) });
      if (writeError) return { data: null, error: { message: writeError } };
      if (kind !== 'insert' && !records.has(slug)) {
        return { data: null, error: { message: 'Project not found' } };
      }
      if (kind !== 'delete' && records.has(payload.slug) && payload.slug !== slug) {
        return { data: null, error: { message: 'Project slug already exists' } };
      }
      if (kind === 'delete') {
        records.delete(slug);
        return { data: { slug }, error: null };
      }
      const saved = { ...(records.get(slug) ?? {}), ...structuredClone(payload) };
      if (kind === 'update') records.delete(slug);
      records.set(saved.slug, saved);
      return { data: { slug: saved.slug }, error: null };
    } }) };
  }
  const client = { from: table => {
    assert.equal(table, 'projects');
    return {
      insert: payload => mutation('insert', payload),
      update: payload => ({ eq: (field, slug) => {
        assert.equal(field, 'slug');
        return mutation('update', payload, slug);
      } }),
      delete: () => ({ eq: (field, slug) => {
        assert.equal(field, 'slug');
        return mutation('delete', undefined, slug);
      } }),
      select: () => ({ eq: (field, slug) => {
        assert.equal(field, 'slug');
        return { maybeSingle: async () => ({ data: records.get(slug) ?? null, error: null }) };
      } }),
    };
  } };
  const guard = { getAdminClient: async () => client };
  const actions = loader({
    '@/integrations/supabase/admin': guard,
    '@/lib/seo/indexnow': { notifyIndexNow: async urls => { indexNow.push(urls); return { submitted: true }; } },
    'next/cache': {
      updateTag: tag => invalidations.tags.push(tag),
      revalidatePath: path => invalidations.paths.push(path),
    },
  })('src/lib/projects.actions.ts');
  const page = loader({
    '@/integrations/supabase/admin': guard,
    'next/navigation': { notFound: () => { throw new Error('TEST_NOT_FOUND'); } },
  })('src/app/admin/projects/[id]/page.tsx');
  async function pageFor(slug) {
    return page.default({ params: Promise.resolve({ id: slug }) });
  }
  function editor(props, patch = {}) {
    const states = [];
    const transitions = [];
    const routing = [];
    const api = loader({
      react: {
        useState: initial => {
          const index = states.length;
          const value = typeof initial === 'function' ? initial() : initial;
          states.push(index === 0 ? { ...value, ...patch } : value);
          return [states[index], update => {
            states[index] = typeof update === 'function' ? update(states[index]) : update;
          }];
        },
        useTransition: () => [false, callback => { transitions.push(callback()); }],
      },
      'next/navigation': { useRouter: () => ({
        replace: url => routing.push(['replace', url]),
        refresh: () => routing.push(['refresh']),
        push: url => routing.push(['push', url]),
      }) },
      '@/lib/projects.actions': actions,
    })('src/app/admin/projects/project-editor.tsx');
    const element = api.default(props);
    assert.equal(element.type, 'form');
    const settled = async () => { await Promise.all(transitions.splice(0)); };
    return {
      element, routing, message: () => states[1],
      submit: async () => { element.props.onSubmit({ preventDefault() {} }); await settled(); },
      settled,
    };
  }
  return { records, mutations, invalidations, indexNow, pageFor, editor, actions };
}

function assertContentPreserved(before, after) {
  for (const [key, value] of Object.entries(before.data)) assert.deepEqual(after.data[key], value);
  assert.equal(after.featured, before.featured);
  assert.equal(after.current_build, before.current_build);
  assert.equal(after.sort_order, before.sort_order);
}

test('renaming an existing project navigates to its persisted slug without creating a duplicate', async () => {
  const f = fixture();
  const before = structuredClone(f.records.get('original-project'));
  const editor = f.editor((await f.pageFor(before.slug)).props, { slug: 'renamed-project' });
  await editor.submit();

  assert.deepEqual(editor.routing, [['replace', '/admin/projects/renamed-project']]);
  assert.equal(editor.message(), 'Saved successfully.');
  assert.equal(f.records.size, 1);
  assert.deepEqual(f.mutations.map(({ kind, slug }) => [kind, slug]), [['update', before.slug]]);
  assertContentPreserved(before, f.records.get('renamed-project'));
  await assert.rejects(f.pageFor(before.slug), /TEST_NOT_FOUND/);
  const currentPage = await f.pageFor('renamed-project');
  assert.equal(currentPage.props.slug, 'renamed-project');
  assert.equal(currentPage.props.initialProject.title, before.title);
  assert.deepEqual(f.invalidations.tags, ['public-projects']);
  for (const path of ['/admin', '/admin/projects', '/admin/projects/original-project',
    '/admin/projects/renamed-project', '/work', '/work/original-project', '/work/renamed-project']) {
    assert.ok(f.invalidations.paths.includes(path), `Missing invalidation for ${path}`);
  }
});

test('saving an existing project without changing its slug refreshes its editor', async () => {
  const f = fixture();
  const editor = f.editor((await f.pageFor('original-project')).props, { title: 'Updated title' });
  await editor.submit();
  assert.deepEqual(editor.routing, [['refresh']]);
  assert.equal(editor.message(), 'Saved successfully.');
  assert.equal(f.records.get('original-project').title, 'Updated title');
  assert.equal(f.records.size, 1);
  assert.equal(f.mutations[0].kind, 'update');
});

test('creating a project still inserts once and replaces the new-project editor URL', async () => {
  const f = fixture({ rows: [] });
  const seed = initialProject();
  const editor = f.editor((await f.pageFor('new')).props, { ...seed, verification: 'verified' });
  await editor.submit();
  assert.deepEqual(editor.routing, [['replace', '/admin/projects/original-project']]);
  assert.equal(editor.message(), 'Saved successfully.');
  assert.equal(f.records.size, 1);
  assert.equal(f.mutations.length, 1);
  assert.equal(f.mutations[0].kind, 'insert');
  assert.equal((await f.pageFor(seed.slug)).props.slug, seed.slug);
});

test('the returned editor URL supports a second rename and a later ordinary edit', async () => {
  const f = fixture();
  const first = f.editor((await f.pageFor('original-project')).props, { slug: 'first-rename' });
  await first.submit();
  const second = f.editor((await f.pageFor('first-rename')).props, { slug: 'second-rename' });
  await second.submit();
  const edit = f.editor((await f.pageFor('second-rename')).props, { title: 'Still editable' });
  await edit.submit();
  assert.deepEqual(first.routing, [['replace', '/admin/projects/first-rename']]);
  assert.deepEqual(second.routing, [['replace', '/admin/projects/second-rename']]);
  assert.deepEqual(edit.routing, [['refresh']]);
  assert.deepEqual(f.mutations.map(({ kind, slug }) => [kind, slug]), [
    ['update', 'original-project'], ['update', 'first-rename'], ['update', 'second-rename'],
  ]);
  assert.equal(f.records.size, 1);
  assert.equal(f.records.get('second-rename').title, 'Still editable');
  assertContentPreserved(initialProject(), f.records.get('second-rename'));
  await assert.rejects(f.pageFor('original-project'), /TEST_NOT_FOUND/);
  await assert.rejects(f.pageFor('first-rename'), /TEST_NOT_FOUND/);
});

test('a renamed project can be deleted using its current slug', async () => {
  const f = fixture();
  await f.editor((await f.pageFor('original-project')).props, { slug: 'renamed-project' }).submit();
  await f.actions.deleteProject((await f.pageFor('renamed-project')).props.slug);
  assert.deepEqual(f.mutations.map(({ kind, slug }) => [kind, slug]), [
    ['update', 'original-project'], ['delete', 'renamed-project'],
  ]);
  assert.equal(f.records.size, 0);
  await assert.rejects(f.pageFor('renamed-project'), /TEST_NOT_FOUND/);
});

test('IndexNow submits changed published projects and skips unchanged saves', async () => {
  const published = { ...initialProject(), state: 'published' };
  const f = fixture({ rows: [published] });
  const project = { ...published, verification: 'verified', title: 'Updated project' };
  const changed = await f.actions.saveProject({ slug: published.slug, project });
  assert.equal(changed.indexNow.submitted, true);
  assert.deepEqual(f.indexNow, [['/work/original-project']]);

  const saved = f.records.get('original-project');
  const unchanged = await f.actions.saveProject({
    slug: saved.slug,
    project: { ...saved, verification: 'verified' },
  });
  assert.equal(unchanged.indexNow.reason, 'disabled');
  assert.equal(f.indexNow.length, 1);
});

test('IndexNow reports a previously published project URL after deletion', async () => {
  const published = { ...initialProject(), state: 'published' };
  const f = fixture({ rows: [published] });
  const result = await f.actions.deleteProject(published.slug);
  assert.equal(result.indexNow.submitted, true);
  assert.deepEqual(f.indexNow, [['/work/original-project']]);
});

test('an unsuccessful update keeps the old record and reports the failure without navigating', async () => {
  const f = fixture({ writeError: 'Write denied in fixture' });
  const before = structuredClone(f.records.get('original-project'));
  const editor = f.editor((await f.pageFor(before.slug)).props, { slug: 'renamed-project' });
  await editor.submit();
  assert.deepEqual(editor.routing, []);
  assert.equal(editor.message(), 'Could not update project: Write denied in fixture');
  assert.deepEqual(f.records.get(before.slug), before);
  assert.equal(f.records.size, 1);
  assert.deepEqual(f.invalidations, { tags: [], paths: [] });
});

test('a conflicting slug reports failure and preserves both existing projects', async () => {
  const original = initialProject();
  const other = { ...initialProject(), slug: 'taken-slug', title: 'Other project' };
  const f = fixture({ rows: [original, other] });
  const editor = f.editor((await f.pageFor(original.slug)).props, { slug: other.slug });
  await editor.submit();
  assert.deepEqual(editor.routing, []);
  assert.equal(editor.message(), 'Could not update project: Project slug already exists');
  assert.equal(f.records.size, 2);
  assert.deepEqual(f.records.get(original.slug), original);
  assert.deepEqual(f.records.get(other.slug), other);
  assert.deepEqual(f.invalidations, { tags: [], paths: [] });
});
