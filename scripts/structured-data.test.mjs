import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loader } from './test-loader.mjs';

const seo = loader()('src/lib/seo/structured-data.ts');

test('entity graphs connect stable person, website and page identifiers', () => {
  const graph = seo.entityGraph(seo.profilePageEntity(`${seo.SITE_ORIGIN}/about`, 'About Charles Wachira'));
  const [person, website, profilePage] = graph['@graph'];
  assert.equal(person['@id'], 'https://www.mcwachira.com/#person');
  assert.equal(person.email, 'mailto:mcwachira@outlook.com');
  assert.equal(website['@id'], 'https://www.mcwachira.com/#website');
  assert.equal(website.publisher['@id'], person['@id']);
  assert.equal(website.creator['@id'], person['@id']);
  assert.equal(profilePage['@type'], 'ProfilePage');
  assert.equal(profilePage.isPartOf['@id'], website['@id']);
  assert.equal(profilePage.mainEntity['@id'], person['@id']);
});

test('JSON-LD serialization prevents script termination and preserves JSON values', () => {
  const payload = { headline: '</script><script>alert(1)</script>', separator: '\u2028value\u2029' };
  const serialized = seo.serializeStructuredData(payload);
  assert.equal(serialized.includes('<'), false);
  assert.equal(serialized.includes('\u2028'), false);
  assert.equal(serialized.includes('\u2029'), false);
  assert.deepEqual(JSON.parse(serialized), payload);
  assert.throws(() => seo.serializeStructuredData(undefined), /JSON serializable/);
});

test('article modification dates are emitted only for valid later, non-future edits', () => {
  const now = new Date('2026-12-28T12:00:00.000Z');
  assert.equal(seo.genuineModifiedDate(undefined, '2026-12-01', now), undefined);
  assert.equal(seo.genuineModifiedDate('not a date', '2026-12-01', now), undefined);
  assert.equal(seo.genuineModifiedDate('2026-11-30', '2026-12-01', now), undefined);
  assert.equal(seo.genuineModifiedDate('2026-12-01', '2026-12-01', now), undefined);
  assert.equal(seo.genuineModifiedDate('2027-01-01', '2026-12-01', now), undefined);
  assert.equal(seo.genuineModifiedDate('2026-12-02', '2026-12-01', now), '2026-12-02T00:00:00.000Z');
});

test('article and project entities refer to the connected author and website', () => {
  const article = seo.articleEntity({ url: 'https://www.mcwachira.com/writing/test', title: 'Test', description: 'Article', datePublished: '2026-12-01', tags: ['Next.js'] });
  const software = seo.projectEntity({ url: 'https://www.mcwachira.com/work/demo', title: 'Demo', description: 'Project', kind: 'engineering', codeRepository: 'https://github.com/mcwachira/demo', technologies: ['TypeScript'] });
  const caseStudy = seo.projectEntity({ url: 'https://www.mcwachira.com/work/case', title: 'Case', description: 'Case study', kind: 'case-study' });
  assert.equal(article['@type'], 'BlogPosting');
  assert.equal(article.datePublished, '2026-12-01T00:00:00.000Z');
  assert.equal('dateModified' in article, false);
  assert.equal(article.author['@id'], seo.PERSON_ID);
  assert.equal(article.publisher['@id'], seo.PERSON_ID);
  assert.equal(article.isPartOf['@id'], seo.WEBSITE_ID);
  assert.equal(software['@type'], 'SoftwareSourceCode');
  assert.equal(software.codeRepository, 'https://github.com/mcwachira/demo');
  assert.deepEqual(software.programmingLanguage, ['TypeScript']);
  assert.deepEqual(software.sameAs, ['https://github.com/mcwachira/demo']);
  assert.equal(caseStudy['@type'], 'CreativeWork');
  assert.equal('codeRepository' in caseStudy, false);
});

test('breadcrumbs use ordered absolute canonical URLs', () => {
  const breadcrumb = seo.breadcrumbEntity('https://www.mcwachira.com/writing/test', [
    { name: 'Home', url: 'https://www.mcwachira.com/' },
    { name: 'Writing', url: 'https://www.mcwachira.com/writing' },
    { name: 'Test', url: 'https://www.mcwachira.com/writing/test' },
  ]);
  assert.deepEqual(breadcrumb.itemListElement.map(item => item.position), [1, 2, 3]);
  assert.ok(breadcrumb.itemListElement.every(item => item.item.startsWith('https://www.mcwachira.com/')));
});
