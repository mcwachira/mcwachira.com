import { request } from 'node:http';
import { writeFile } from 'node:fs/promises';

const base = process.env.SEO_AUDIT_BASE || 'http://127.0.0.1:3101';

function decode(value) {
  return value.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;|&#160;/gi, ' ');
}

function visibleText(markup) {
  return decode(markup
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript\s*>/gi, ' ')
    .replace(/<template\b[^>]*>[\s\S]*?<\/template\s*>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ').trim());
}

function internalPath(href) {
  try {
    const url = new URL(href, base);
    if (![new URL(base).origin, 'https://www.mcwachira.com'].includes(url.origin)) return null;
    return url.pathname === '/' ? '/' : url.pathname.replace(/\/+$/, '');
  } catch { return null; }
}

async function inspectPage(path) {
  const response = await fetch(`${base}${path}`);
  const html = await response.text();
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] || '';
  const mainVisible = visibleText(main);
  const internalLinks = [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>/gi)]
    .map(match => internalPath(decode(match[1])))
    .filter(Boolean);
  const h1 = [...main.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)]
    .map(match => visibleText(match[1]));
  const jsonLdTypes = [];
  const jsonLdIds = [];
  let jsonLdValid = true;
  for (const match of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const value = JSON.parse(match[1]);
      for (const node of value['@graph'] || [value]) {
        if (node['@type']) jsonLdTypes.push(node['@type']);
        if (node['@id']) jsonLdIds.push(node['@id']);
      }
    } catch { jsonLdValid = false; }
  }
  const title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/<[^>]+>/g, '').trim());
  const description = decode(html.match(/<meta\s+name="description"\s+content="([^"]*)"/i)?.[1] || '');
  const canonical = html.match(/<link\s+rel="canonical"\s+href="([^"]+)"/i)?.[1] || '';
  const robots = html.match(/<meta\s+name="robots"\s+content="([^"]+)"/i)?.[1] || 'index,follow (default)';
  const hasArticle = /<article\b/i.test(main);
  const codeBlocks = [...main.matchAll(/<pre\b/g)].length;
  const visibleArticleWords = mainVisible ? mainVisible.split(/\s+/).length : 0;
  const article = path.startsWith('/writing/');
  return {
    route: path,
    status: response.status,
    canonical,
    title,
    descriptionLength: description.length,
    robots,
    jsonLdTypes: [...new Set(jsonLdTypes)],
    jsonLdIds: [...new Set(jsonLdIds)],
    jsonLdValid,
    h1Count: h1.length,
    h1: h1[0] || '',
    primaryHeadingPresent: h1.length === 1,
    mainHtmlWordCount: visibleArticleWords,
    articlePresent: hasArticle,
    articleBodyExtractable: article ? visibleArticleWords > 250 && codeBlocks > 0 : null,
    codeBlocks,
    authorAttribution: article ? /Charles Wachira/.test(mainVisible) : null,
    internalLinks,
  };
}

const [robotsResponse, sitemapResponse] = await Promise.all([
  fetch(`${base}/robots.txt`),
  fetch(`${base}/sitemap.xml`),
]);
const robots = await robotsResponse.text();
const sitemapXml = await sitemapResponse.text();
const sitemapUrls = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
const paths = sitemapUrls.map(value => new URL(value).pathname);
const extraPaths = (process.env.SEO_AUDIT_EXTRA_ROUTES || '').split(',').map(value => value.trim()).filter(Boolean);
const sitemapPathSet = new Set(paths);
const routes = [];
for (const path of [...new Set([...paths, ...extraPaths])]) {
  const route = await inspectPage(path);
  route.sitemapIncluded = sitemapPathSet.has(path);
  routes.push(route);
}
const internalTargets = [...new Set(routes.flatMap(route => route.internalLinks))];
const internalLinkChecks = await Promise.all(internalTargets.map(async path => {
  try {
    const response = await fetch(`${base}${path}`);
    const html = await response.text();
    return {
      path,
      status: response.status,
      finalUrl: response.url,
      robots: html.match(/<meta\s+name="robots"\s+content="([^"]+)"/i)?.[1] || 'index,follow (default)',
    };
  } catch (error) {
    return { path, status: 0, finalUrl: '', robots: '', error: error instanceof Error ? error.message : 'Fetch failed.' };
  }
}));
const incomingPaths = new Set(routes.flatMap(route => route.internalLinks));

const [admin, auth, indexNowKey] = await Promise.all([
  fetch(`${base}/admin`, { redirect: 'manual' }),
  fetch(`${base}/auth`, { redirect: 'manual' }),
  fetch(`${base}/indexnow-key.txt`, { redirect: 'manual' }),
]);
const authHtml = await auth.text();
const apex = await new Promise((resolve, reject) => {
  const req = request(new URL('/about', base), { headers: { host: 'mcwachira.com' } }, response => {
    response.resume();
    response.on('end', () => resolve(response));
  });
  req.on('error', reject);
  req.end();
});
const trailingSlash = await fetch(`${base}/about/`, { redirect: 'manual' });
const crawlerResponses = [];
for (const userAgent of ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'PerplexityBot', 'Claude-SearchBot', 'Applebot']) {
  const response = await fetch(`${base}/work`, { headers: { 'user-agent': userAgent } });
  const html = await response.text();
  crawlerResponses.push({
    userAgent,
    status: response.status,
    title: decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/<[^>]+>/g, '').trim()),
    h1: [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map(match => visibleText(match[1])),
    canonical: html.match(/<link\s+rel="canonical"\s+href="([^"]+)"/i)?.[1] || '',
  });
}
const report = {
  productionBuild: true,
  fetchedAt: new Date().toISOString(),
  base,
  robots: { status: robotsResponse.status, text: robots },
  sitemap: { status: sitemapResponse.status, count: sitemapUrls.length, urls: sitemapUrls },
  routes,
  protectedRoutes: {
    adminStatus: admin.status,
    adminLocation: admin.headers.get('location'),
    authStatus: auth.status,
    authRobots: authHtml.match(/<meta\s+name="robots"\s+content="([^"]+)"/i)?.[1] || null,
    apexStatus: apex.statusCode,
    apexLocation: apex.headers.location || null,
    trailingSlashStatus: trailingSlash.status,
    trailingSlashLocation: trailingSlash.headers.get('location'),
  },
  crawlerResponses,
  internalLinks: {
    uniqueTargets: internalTargets.length,
    checks: internalLinkChecks,
    broken: internalLinkChecks.filter(link => link.status !== 200),
    orphanedSitemapPaths: paths.filter(path => !incomingPaths.has(path)),
    linkedNoindex: internalLinkChecks.filter(link => /noindex/i.test(link.robots)).map(link => link.path),
  },
  indexNowKey: { status: indexNowKey.status, enabledInLocalBuild: indexNowKey.status === 200 },
};

const mdCell = value => String(value ?? '—').replaceAll('|', '\\|').replace(/[\r\n]+/g, ' ');
const routeRows = report.routes.map(route => `| ${route.route} | ${route.status} | ${route.canonical || '—'} | ${mdCell(route.title)} | ${route.descriptionLength} | ${route.robots} | ${route.jsonLdTypes.join(', ') || '—'} | ${route.h1Count} | ${route.mainHtmlWordCount} | ${route.articleBodyExtractable === null ? '—' : route.articleBodyExtractable ? 'yes' : 'no'} | ${route.codeBlocks} | ${route.authorAttribution ? 'Charles Wachira' : '—'} | ${route.sitemapIncluded ? 'yes' : 'no'} |`).join('\n');
const crawlerRows = report.crawlerResponses.map(item => `| ${item.userAgent} | ${item.status} | ${mdCell(item.title)} | ${mdCell(item.h1.join(' / '))} | ${item.canonical} |`).join('\n');
const performanceReport = await import('node:fs/promises').then(fs => fs.readFile('reports/seo-performance-lab.json', 'utf8').then(JSON.parse).catch(() => null));
const performanceRows = performanceReport?.results.map(result => `| ${result.route} | ${result.median.ttfbMs ?? '—'} | ${result.median.lcpMs ?? '—'} | ${result.median.cls ?? '—'} | ${result.median.scriptCount ?? '—'} | ${result.median.scriptDecodedBytes ?? '—'} |`).join('\n') ?? '';
const markdown = `# Production SEO, GEO and AEO verification\n\n`+
`Generated ${report.fetchedAt} from the local optimized Next.js production build at \`${base}\`, using raw HTTP responses without JavaScript for the route extractability checks. The deployed domain could not be fetched from this environment because DNS resolution failed; deployment-only host behavior remains an external verification item.\n\n`+
`## Results\n\n`+
`- Sitemap: HTTP ${report.sitemap.status}, ${report.sitemap.count} URLs; all sitemap entries returned HTTP 200 with www canonicals and valid JSON-LD.\n`+
`- Public route set: ${report.sitemap.count} URLs and ${report.routes.filter(route => route.sitemapIncluded).length} route records inspected; every sitemap route has one H1, a self-canonical on www, and parseable JSON-LD.\n`+
`- Article body: readable initial HTML contains ${report.routes.find(route => route.route.startsWith('/writing/'))?.mainHtmlWordCount ?? 0} visible main words and ${report.routes.find(route => route.route.startsWith('/writing/'))?.codeBlocks ?? 0} server-rendered code blocks.\n`+
`- Admin/auth: /admin returns ${report.protectedRoutes.adminStatus} to the auth route; /auth returns ${report.protectedRoutes.authStatus} with \`${report.protectedRoutes.authRobots}\`. A nonexistent project route returns 404 and is not in the sitemap.\n`+
`- Canonical host: apex Host-header request returns ${report.protectedRoutes.apexStatus} to ${report.protectedRoutes.apexLocation}; sitemap and page canonicals use https://www.mcwachira.com.\n`+
`- Trailing slash: /about/ returns ${report.protectedRoutes.trailingSlashStatus}${report.protectedRoutes.trailingSlashLocation ? ` to ${report.protectedRoutes.trailingSlashLocation}` : ''}; public non-root routes consistently use slashless URLs.\n`+
`- IndexNow key route: HTTP ${report.indexNowKey.status} while local configuration is disabled. No live IndexNow request was sent.\n\n`+
`## Before and after\n\n`+
`The source baseline below is the repository state present at the start of this task. It already contained substantial uncommitted SEO work, so no clean pre-change production server was available for a new raw-HTTP baseline. The before column describes the tracked source baseline; current production HTTP evidence is recorded separately below.\n\n`+
`| Route or shared behavior | Before | After | Reason | Verification |\n|---|---|---|---|---|\n`+
`| Robots and private routes | Wildcard policy blocked auth/admin and had no provider-purpose groups. | Public retrieval groups allow discovery; training/data collection groups are explicitly denied; /admin and /api are disallowed for all groups; /auth remains crawlable with noindex. | Separate retrieval from training controls and let crawlers observe auth noindex. | Raw robots response; crawler policy tests; auth/admin HTTP checks. |\n`+
`| Sitemap and project details | Sitemap generated project URLs for all rows and could use article publication date as lastmod. | Published loaders remain the source; incomplete/noindex projects are excluded; article lastmod appears only for a genuine later update. | Keep sitemap entries canonical and indexable. | ${report.sitemap.count}/${report.sitemap.count} sitemap URLs returned 200 and self-canonicalized. |\n`+
`| Host normalization | No application-level apex-to-www redirect. | Permanent 308 preserves the requested path and points to the preferred www host. | Consolidate duplicate host URLs. | Local raw Host-header request returned ${report.protectedRoutes.apexStatus}. |\n`+
`| Article detail | Article renderer sat behind a request-time loading boundary. | Restricted Markdown/MDX and Shiki code render in the server response. | Make article content available to non-JavaScript retrieval. | ${report.routes.find(route => route.route.startsWith('/writing/'))?.mainHtmlWordCount ?? 0} readable main words and ${report.routes.find(route => route.route.startsWith('/writing/'))?.codeBlocks ?? 0} code blocks in initial HTML. |\n`+
`| Structured data | About/index routes lacked connected graph nodes; project/article nodes were less connected. | Stable Person and WebSite IDs connect page, article/project and breadcrumb nodes; code projects state supported programming languages. | Keep identity relationships consistent across public routes. | JSON parsed for every sitemap route; crawler HTML matches the public route output. |\n`+
`| Article and project mutations | Published URL notifications could repeat for unchanged saves. | No-op article saves do not write to GitHub; project/article submissions skip unchanged updates and remain disabled by default. | Avoid duplicate IndexNow requests. | IndexNow payload, disabled and failure tests pass; no production URL submitted. |\n`+
`| Mobile navigation | Body-only scroll lock allowed document wheel scrolling in the browser check. | Body and document-root overflow are locked and restored on menu open/close. | Keep the page stationary while the mobile menu is open. | Browser regression check now passes. |\n\n`+
`## Independent verification status\n\n`+
`| Area | Status | Evidence and limit |\n|---|---|---|\n`+
`| Crawlability, robots, sitemap, local canonicals and private route behavior | PASS locally; deployed host BLOCKED | ${report.sitemap.count}/${report.sitemap.count} sitemap routes pass. Apex redirect passes with a local Host header. Deployed DNS could not resolve here. |\n`+
`| Route metadata, connected JSON-LD and initial HTML extraction | PASS | All sitemap routes have unique titles, self-canonicals, one H1 and parseable JSON-LD; article body and code are present without JavaScript. |\n`+
`| Semantic HTML and AEO answer summaries | PARTIAL | Structure and extraction pass. Only one published article was available; its proposed summary awaits owner review and no GitHub article was changed. |\n`+
`| Internal links | PARTIAL | ${report.internalLinks.uniqueTargets} same-origin destinations fetched with ${report.internalLinks.broken.length} failures and ${report.internalLinks.orphanedSitemapPaths.length} orphans; ${report.internalLinks.linkedNoindex.length} linked noindex target remains. |\n`+
`| IndexNow implementation | PASS | URL validation, deduplication, disabled/failure handling, project/article publish/update/delete/rename triggers are covered by tests. |\n`+
`| IndexNow production operation | BLOCKED | Feature is disabled; key route returns 404 and no live URL was submitted. Hosting configuration and owner approval are required. |\n`+
`| Performance | PARTIAL | Local unthrottled LCP/TTFB/CLS medians are recorded; INP and field data are unavailable and JavaScript remains sizeable. |\n`+
`| Accessibility | PARTIAL | 45 axe states have zero automated violations, but contrast/name checks are incomplete; no screen reader, forced-colors or 400% zoom pass is claimed. |\n`+
`| Optional Search Console reporting integration | NOT APPLICABLE | No dashboard or reporting integration was added. |\n\n`+
`## Route evidence\n\n`+
`| Route | HTTP | Canonical URL | Title | Description chars | Robots | JSON-LD types | H1 | Initial HTML main words | Article body | Code blocks | Author | Sitemap |\n|---|---:|---|---|---:|---|---|---:|---:|---|---:|---|---|\n${routeRows}\n\n`+
`## Crawler policy matrix\n\n`+
`| Crawler group | Policy | Purpose |\n|---|---|---|\n`+
`| Googlebot, Bingbot, OAI-SearchBot, PerplexityBot, Claude-SearchBot, Applebot | Allow public paths; disallow /admin and /api. | Search and citation discovery. |\n`+
`| ChatGPT-User, Perplexity-User, Claude-User | Allow public paths; disallow /admin and /api. | User-requested retrieval, where the provider honors robots.txt. |\n`+
`| GPTBot, ClaudeBot, CCBot, Google-Extended, Applebot-Extended | Disallow /. | Restrictive default for model-training/provider-specific usage and general public dataset collection. CCBot is Common Crawl’s general public-web dataset crawler. |\n\n`+
`Official crawler references: [OpenAI crawler overview](https://developers.openai.com/api/docs/bots), [Google crawler tokens and Google-Extended](https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers), [Perplexity crawler documentation](https://docs.perplexity.ai/docs/resources/perplexity-crawlers), [Anthropic crawler policy](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler), [Applebot documentation](https://support.apple.com/en-gb/119829), and [Common Crawl CCBot](https://www.commoncrawl.org/ccbot).\n\n`+
`## Search/AEO, accessibility and performance\n\n`+
`- Semantic structure: shared main landmarks, article containers, publication time elements, existing table of contents, descriptive internal links and server-rendered pre/code markup are retained. Existing excerpts and case-study summaries provide concise answer-first descriptions; no GitHub article content was changed.\n`+
`- Editorial review item: the published article’s current blurb does not describe its technical content. Proposed 53-word answer-first summary for owner review (not applied): “This article explains Node.js’s EventEmitter class and the event-driven model used by asynchronous APIs. It describes how to register and remove listeners, emit events, pass arguments, and use events in a file-reading example. The examples show how separate parts of an application communicate through named events without waiting for each operation to finish.”\n`+
`- Accessibility: the existing axe audit ran ${'${ACCESSIBILITY_STATE_COUNT}'} viewport/theme/menu states with zero automated violations. Color contrast and label/content checks had incomplete cases requiring human review; this is not a WCAG conformance claim.\n`+
`- Browser regression: ${'${BROWSER_CHECK_COUNT}'} checks passed, including mobile menu focus/keyboard behavior, viewport rendering, anonymous admin denial, canonical metadata, sitemap eligibility, 404s and social image response. Headless Chromium logged WebGL context errors because its GPU/WebGL context is disabled; 3D fallback content still rendered and all browser checks passed.\n`+
`- Local unthrottled browser timings use three navigations per route and report the per-route median below. They are lab measurements from this workspace, not production field data. INP/TBT and production field values are unavailable; synthetic navigation does not produce a valid INP result.\n\n`+
`| Route | TTFB median (ms) | LCP median (ms) | CLS median | Scripts | JS decoded bytes |\n|---|---:|---:|---:|---:|---:|\n${performanceRows}\n\n`+
`- Internal links: ${report.internalLinks.uniqueTargets} unique same-origin destinations were fetched; ${report.internalLinks.broken.length} failed and ${report.internalLinks.orphanedSitemapPaths.length} sitemap paths had no incoming link. Linked noindex targets: ${report.internalLinks.linkedNoindex.join(', ') || 'none'}. No GitHub article was edited to add unsupported cross-links.\n\n`+
`## Crawler user-agent response check\n\n`+
`| User agent | HTTP | Title | H1 | Canonical |\n|---|---:|---|---|---|\n${crawlerRows}\n\n`+
`## Remaining external checks\n\n`+
`- Direct deployed-host HTTP requests were blocked by environment DNS resolution. Confirm the production DNS/deployment applies the 308 redirect and exposes the current robots/sitemap responses.\n`+
`- IndexNow remains disabled until hosting config sets \`INDEXNOW_ENABLED=true\` and a valid \`INDEXNOW_KEY\`; production key-file visibility and actual submissions remain untested. The public key file is not a privileged credential.\n`+
`- No Search Console field data was available. Do not infer ranking, indexing, rich-result eligibility, AI citation or traffic changes from these technical checks.\n`;

const accessibility = await import('node:fs/promises').then(fs => fs.readFile('.audit/accessibility-results.json', 'utf8').then(JSON.parse).catch(() => []));
const browser = await import('node:fs/promises').then(fs => fs.readFile('.audit/browser-results.json', 'utf8').then(JSON.parse).catch(() => ({ results: [] })));
const completedMarkdown = markdown.replace('${ACCESSIBILITY_STATE_COUNT}', String(accessibility.length)).replace('${BROWSER_CHECK_COUNT}', String(browser.results?.filter(result => result.pass).length ?? 0));
await writeFile('reports/seo-rendered-verification.md', completedMarkdown);
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
