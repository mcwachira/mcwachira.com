import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loader } from './test-loader.mjs';

const { parseMarkdown } = loader()('src/lib/writing/parse.ts');
const { validateFrontmatter } = loader()('src/lib/writing/types.ts');
const articleTitle = 'A useful article';
const articleDescription = 'A nonempty article description.';

function rawFrontmatter(extra = {}) {
  return {
    title: articleTitle, slug: 'useful-article', description: articleDescription,
    date: '2026-11-01', published: true, tags: ['TypeScript'], ...extra,
  };
}

function fixture(frontmatter) {
  const article = { frontmatter, content: '## Details\n\nUseful body.', format: 'markdown', readingTime: '1 min read' };
  return loader({
    '@/lib/writing': {
      getArticleBySlug: async slug => slug === frontmatter.slug ? article : null,
      getAllArticles: async () => [],
      getPublishedArticleSlugs: async () => [frontmatter.slug],
      GitHubContentError: class extends Error {},
    },
    '@/components/page-layout': { Page: ({ children }) => children },
    '@/components/writing': { ArticleRenderer: () => null },
    '@/components/structured-data': { StructuredData: ({ data }) => ({ type: 'script', props: { dangerouslySetInnerHTML: { __html: JSON.stringify(data) } } }) },
    'next/navigation': { notFound: () => { throw new Error('TEST_NOT_FOUND'); } },
  })('src/app/writing/[slug]/page.tsx');
}

test('article body uses the safe server renderer without a request-time loading boundary', () => {
  const route = readFileSync('src/app/writing/[slug]/page.tsx', 'utf8');
  const renderer = readFileSync('src/components/writing/article-renderer.tsx', 'utf8');
  assert.match(route, /<ArticleRenderer content=\{post\.body\} format=\{post\.format\} \/>/);
  assert.doesNotMatch(route, /<Suspense|ArticleContentLoading/);
  assert.doesNotMatch(renderer, /await io\(\)/);
  assert.match(renderer, /react-markdown/);
  assert.match(renderer, /compileMDX/);
});

async function assertMetadataAndStructuredData(frontmatter, expectedTitle, expectedDescription) {
  const route = fixture(frontmatter);
  const props = { params: Promise.resolve({ slug: frontmatter.slug }) };
  const metadata = await route.generateMetadata(props);
  for (const fields of [metadata, metadata.openGraph, metadata.twitter]) {
    assert.equal(fields.title, expectedTitle);
    assert.equal(fields.description, expectedDescription);
    assert.ok(fields.title.trim().length > 0);
    assert.ok(fields.description.trim().length > 0);
  }
  assert.equal(metadata.alternates.canonical, 'https://www.mcwachira.com/writing/useful-article');
  assert.deepEqual(metadata.authors, [{ name: 'Charles Wachira', url: 'https://www.mcwachira.com/about' }]);
  const page = await route.default(props);
  const structuredElement = page.props.children.find(child => child.type.name === 'StructuredData');
  const structuredScript = structuredElement.type(structuredElement.props);
  const data = JSON.parse(structuredScript.props.dangerouslySetInnerHTML.__html);
  const nodes = data['@graph'];
  const person = nodes.find(node => node['@id'] === 'https://www.mcwachira.com/#person');
  const website = nodes.find(node => node['@id'] === 'https://www.mcwachira.com/#website');
  const article = nodes.find(node => node['@type'] === 'BlogPosting');
  const breadcrumb = nodes.find(node => node['@type'] === 'BreadcrumbList');
  assert.ok(person);
  assert.ok(website);
  assert.equal(website.publisher['@id'], person['@id']);
  assert.equal(article.headline, expectedTitle);
  assert.equal(article.description, expectedDescription);
  assert.equal(article.url, metadata.alternates.canonical);
  assert.equal(article.author['@id'], person['@id']);
  assert.equal(article.publisher['@id'], person['@id']);
  assert.equal(article.isPartOf['@id'], website['@id']);
  assert.ok(breadcrumb.itemListElement.length === 3);
  assert.equal('dateModified' in article, false);
}

for (const [label, optional, expectedTitle, expectedDescription] of [
  ['missing', {}, articleTitle, articleDescription],
  ['empty', { seoTitle: '', seoDescription: '' }, articleTitle, articleDescription],
  ['whitespace', { seoTitle: '  \t ', seoDescription: ' \n ' }, articleTitle, articleDescription],
  ['custom', { seoTitle: 'Custom SEO title', seoDescription: 'Custom SEO description.' }, 'Custom SEO title', 'Custom SEO description.'],
  ['padded custom', { seoTitle: '  Custom SEO title  ', seoDescription: '  Custom SEO description.  ' }, 'Custom SEO title', 'Custom SEO description.'],
  ['independent fallback', { seoTitle: '', seoDescription: 'Custom SEO description.' }, articleTitle, 'Custom SEO description.'],
]) {
  test(`article SEO ${label} fields: validated metadata, social fields and JSON-LD agree`, async () => {
    const frontmatter = validateFrontmatter(rawFrontmatter(optional));
    if (expectedTitle === articleTitle) assert.equal(frontmatter.seoTitle, undefined);
    if (expectedDescription === articleDescription) assert.equal(frontmatter.seoDescription, undefined);
    await assertMetadataAndStructuredData(frontmatter, expectedTitle, expectedDescription);
  });
}

test('article metadata also falls back for blank optional values at its content boundary', async () => {
  await assertMetadataAndStructuredData(rawFrontmatter({ seoTitle: ' \t ', seoDescription: '' }), articleTitle, articleDescription);
});

test('article dateModified uses only a genuine later frontmatter updatedAt value', async () => {
  const frontmatter = validateFrontmatter(rawFrontmatter({ updatedAt: '2026-12-02' }));
  const route = fixture(frontmatter);
  const page = await route.default({ params: Promise.resolve({ slug: frontmatter.slug }) });
  const structuredElement = page.props.children.find(child => child.type.name === 'StructuredData');
  const structuredScript = structuredElement.type(structuredElement.props);
  const article = JSON.parse(structuredScript.props.dangerouslySetInnerHTML.__html)['@graph'].find(node => node['@type'] === 'BlogPosting');
  assert.equal(article.datePublished, '2026-11-01T00:00:00.000Z');
  assert.equal(article.dateModified, '2026-12-02T00:00:00.000Z');
});

test('Markdown frontmatter blanks normalize before the article loader exposes them', async () => {
  const markdown = '---\ntitle: A useful article\nslug: useful-article\ndescription: A nonempty article description.\ndate: 2026-11-01\npublished: true\nseoTitle: ""\nseoDescription: "   "\n---\n## Details\n\nUseful body.';
  const parsed = parseMarkdown(markdown, 'markdown', 'useful-article.md');
  assert.equal(parsed.frontmatter.seoTitle, undefined);
  assert.equal(parsed.frontmatter.seoDescription, undefined);
  await assertMetadataAndStructuredData(parsed.frontmatter, articleTitle, articleDescription);
});

test('article optional SEO fields still reject invalid non-string values', () => {
  for (const field of ['seoTitle', 'seoDescription']) {
    for (const invalid of [null, 12, true, [], {}]) {
      assert.throws(() => validateFrontmatter(rawFrontmatter({ [field]: invalid })), new RegExp(`${field} must be a string`));
    }
  }
});
