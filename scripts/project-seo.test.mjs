import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loader } from './test-loader.mjs';

function projectRoute(summary) {
  const row = { slug: 'fixture-project', kind: 'engineering', title: 'Fixture project', data: { summary } };
  return loader({
    '@/lib/content.functions': { listProjects: async () => [row] },
    '@/lib/content': {
      toBuild: value => ({ ...value.data, slug: value.slug, title: value.title, technologies: [], github: '' }),
      toCaseStudy: value => ({ ...value.data, slug: value.slug, title: value.title }),
    },
    '@/components/page-layout': { Page: ({ children }) => children },
    '@/components/structured-data': { StructuredData: () => null },
    '@/components/project-visuals': { FlowDiagram: () => null, ProjectVisual: () => null },
  })('src/app/work/[slug]/page.tsx');
}

test('published projects without a real summary receive noindex metadata', async () => {
  const route = projectRoute('');
  const metadata = await route.generateMetadata({ params: Promise.resolve({ slug: 'fixture-project' }) });
  assert.deepEqual(metadata.robots, { index: false, follow: true });
  assert.equal('description' in metadata, false);
});

test('projects with verified summaries keep indexable canonical metadata', async () => {
  const route = projectRoute('A verified summary of the implemented project.');
  const metadata = await route.generateMetadata({ params: Promise.resolve({ slug: 'fixture-project' }) });
  assert.deepEqual(metadata.robots, { index: true, follow: true });
  assert.equal(metadata.description, 'A verified summary of the implemented project.');
  assert.equal(metadata.alternates.canonical, 'https://www.mcwachira.com/work/fixture-project');
});
