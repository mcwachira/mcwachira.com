import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as mdx from 'next-mdx-remote/rsc';
import ReactMarkdown, { MarkdownAsync } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { loader } from './test-loader.mjs';

const copyButton = ({ value, ...props }) => createElement('button', { ...props, 'aria-label': 'Copy code', 'data-copy-value': value }, 'Copy code');
const load = loader({
  'next-mdx-remote/rsc': mdx,
  'react-markdown': { __esModule: true, default: ReactMarkdown, MarkdownAsync },
  'remark-gfm': { __esModule: true, default: remarkGfm },
  '@/components/ui/code-block': { CodeBlockCopyButton: copyButton },
});
const { ArticleRenderer } = load('src/components/writing/article-renderer.tsx');
const components = load('src/components/writing/mdx-components.tsx');
const { extractArticleHeadings } = load('src/lib/writing/article-headings.ts');
const shiki = load('src/lib/writing/shiki.ts');
const fallback = 'This article cannot be displayed right now. Please explore the other notes.';
const render = async (content, format = 'mdx') => renderToStaticMarkup(await ArticleRenderer({ content, format }));

for (const [label, source] of [
  ['missing required href', '<ExternalLink>Missing destination</ExternalLink>'],
  ['boolean href', '<ExternalLink href>Boolean destination</ExternalLink>'],
  ['empty href', '<ExternalLink href="">Empty destination</ExternalLink>'],
  ['unsafe href', '<ExternalLink href="javascript:alert(1)">Unsafe destination</ExternalLink>'],
  ['invalid callout type', '<Callout type="unknown">Invalid callout</Callout>'],
  ['boolean optional title', '<Callout title>Invalid title</Callout>'],
  ['boolean code language', '<CodeExample language>Invalid language</CodeExample>'],
  ['missing image source', '<ImageWithCaption />'],
  ['invalid image dimension', '<ImageWithCaption src="/diagram.png" width="wide" />'],
  ['missing video identifier', '<YouTubeEmbed />'],
  ['boolean video identifier', '<YouTubeEmbed videoId />'],
  ['boolean table caption', '<ComparisonTable caption />'],
  ['boolean native link href', '<a href>Invalid native link</a>'],
  ['boolean native image source', '<img src />'],
]) {
  test(`malformed MDX props: ${label} renders a controlled article fallback`, async t => {
    const errorLog = t.mock.method(console, 'error', () => {});
    const html = await render(source);
    assert.equal(html, `<p role="status">${fallback}</p>`);
    assert.equal(errorLog.mock.callCount(), 1);
    assert.deepEqual(errorLog.mock.calls[0].arguments, ['An article contains malformed or unsupported MDX.']);
  });
}

test('all supported static MDX components keep rendering with valid props and defaults', async () => {
  const html = await render([
    '<Callout title="A note">Useful note</Callout>',
    '<CodeExample language="js" filename="example.js">const answer = 42;</CodeExample>',
    '<ImageWithCaption src="/diagram.png" alt="System diagram" caption="Example diagram" width="640" height="360" />',
    '<YouTubeEmbed videoId="fixture-clip" title="Example video" />',
    '<ComparisonTable caption="Default table" />',
    '<ExternalLink href="https://example.test/docs">External documentation</ExternalLink>',
  ].join('\n\n'));
  assert.ok(!html.includes(fallback));
  assert.match(html, /Useful note/);
  assert.match(html, /example\.js/);
  assert.match(html, /data-code-language="js"/);
  assert.match(html, /aria-label="Copy code"/);
  assert.match(html, /--shiki-light:/);
  assert.match(html, /--shiki-dark:/);
  assert.match(html, /alt="System diagram"/);
  assert.match(html, /width="640" height="360"/);
  assert.match(html, /<figcaption[^>]*>Example diagram<\/figcaption>/);
  assert.match(html, /https:\/\/www\.youtube\.com\/embed\/fixture-clip/);
  assert.match(html, /<caption[^>]*>Default table<\/caption>/);
  assert.match(html, /href="https:\/\/example\.test\/docs" target="_blank" rel="noopener noreferrer"/);
});

test('static defaults and native boolean details remain supported', async () => {
  const html = await render([
    '<Callout>Default note</Callout>',
    '<CodeExample>plain text</CodeExample>',
    '<ImageWithCaption src="/decorative.png" />',
    '<ComparisonTable />',
    '<details open><summary>Details</summary><p>Expanded content</p></details>',
    '<ExternalLink href="/work">Work</ExternalLink>',
    '<ExternalLink href="#section">Section</ExternalLink>',
    '<ExternalLink href="mailto:fixture@example.test">Email</ExternalLink>',
  ].join('\n\n'));
  assert.ok(!html.includes(fallback));
  assert.match(html, /aria-label="note"/);
  assert.match(html, /alt=""/);
  assert.match(html, /<details open="">/);
  assert.match(html, /Expanded content/);
  assert.match(html, /href="\/work"/);
  assert.match(html, /href="#section"/);
  assert.match(html, /href="mailto:fixture@example\.test"/);
});

test('direct mapped components safely contain malformed runtime props', () => {
  for (const [name, props] of [
    ['ExternalLink', { href: true, children: 'Link' }],
    ['ExternalLink', { children: 'Link' }],
    ['ImageWithCaption', { src: false }],
    ['YouTubeEmbed', { videoId: false }],
    ['Callout', { type: '__proto__', children: 'Note' }],
    ['CodeExample', { language: {}, children: 'Code' }],
    ['ComparisonTable', { headers: true, rows: [] }],
    ['ComparisonTable', { headers: ['Column'], rows: [['Value'], false] }],
  ]) {
    assert.equal(renderToStaticMarkup(createElement(components[name], props)), `<p role="status">${fallback}</p>`);
  }
});

test('ComparisonTable retains valid local array props without enabling MDX expressions', () => {
  const html = renderToStaticMarkup(createElement(components.ComparisonTable, {
    headers: ['Property', 'Value'], rows: [['Count', 2]], caption: 'Properties',
  }));
  assert.match(html, /<caption[^>]*>Properties<\/caption>/);
  assert.match(html, /<th[^>]*>Property<\/th>/);
  assert.match(html, /<td[^>]*>Count<\/td>/);
  assert.match(html, /<td[^>]*>2<\/td>/);
});

test('Markdown and MDX retain headings, lists, links and code', async () => {
  const source = '## Details\n\nUseful content.\n\n- First\n- Second\n\n[Docs](https://example.test)\n\n```js\nconst answer = 42;\n```';
  for (const format of ['markdown', 'mdx']) {
    const html = await render(source, format);
    assert.ok(!html.includes(fallback));
    assert.match(html, /<h2[^>]*>Details<\/h2>/);
    assert.match(html, /id="details"/);
    assert.match(html, /<li[^>]*>First<\/li>/);
    assert.match(html, /href="https:\/\/example\.test"/);
    assert.match(html, /const answer = 42;/);
    assert.match(html, /data-code-language="js"/);
    assert.match(html, /aria-label="Copy code"/);
    assert.match(html, /--shiki-light:/);
  }
});

test('article contents follow real headings, ignore fenced code and keep duplicate anchors unique', () => {
  const headings = extractArticleHeadings([
    '# EventEmitter',
    '',
    '## Basic **example**',
    '',
    '### [Register listeners](https://example.test)',
    '',
    '## Basic example',
    '',
    '> ### Quoted heading',
    '',
    '```ts',
    '## This heading is code',
    '```',
    '',
    'Paragraph text with no section.',
  ].join('\n'));
  assert.deepEqual(headings, [
    { id: 'eventemitter', level: 2, title: 'EventEmitter' },
    { id: 'basic-example', level: 2, title: 'Basic example' },
    { id: 'register-listeners', level: 3, title: 'Register listeners' },
    { id: 'basic-example-2', level: 2, title: 'Basic example' },
    { id: 'quoted-heading', level: 3, title: 'Quoted heading' },
  ]);
});

test('light code highlighting uses the accessible paper token palette', async () => {
  await shiki.prepareArticleHighlighter();
  const html = shiki.highlightedCodeHtml('// example\nconst greet = (name) => name;', 'javascript');
  assert.match(html, /mcwachira-paper/);
  assert.match(html, /--shiki-light:#8A3B00/i);
  assert.match(html, /--shiki-light:#A61B1B/i);
  assert.match(html, /--shiki-light:#56616D/i);
  assert.doesNotMatch(html, /--shiki-light:#E36209/i);
  assert.doesNotMatch(html, /--shiki-light:#D73A49/i);
  assert.doesNotMatch(html, /--shiki-light:#6A737D/i);
});

test('executable MDX and unsafe attributes still reject before rendering', async t => {
  t.mock.method(console, 'error', () => {});
  globalThis.__mdxPropsExecuted = false;
  try {
    for (const source of [
      '{globalThis.__mdxPropsExecuted = true}',
      'import fs from "node:fs"\n\n# Unsafe import',
      '<script>alert(1)</script>',
      '<Unknown />',
      '<div onClick="alert(1)" />',
      '<div className="fixed inset-0" />',
      '<div {...props} />',
      '<Callout type={"note"}>Expression</Callout>',
      '<a href="javascript:alert(1)">Unsafe link</a>',
      '[Unsafe](javascript:alert%281%29)',
    ]) assert.equal(await render(source), `<p role="status">${fallback}</p>`);
    assert.equal(globalThis.__mdxPropsExecuted, false);
  } finally { delete globalThis.__mdxPropsExecuted; }
});
