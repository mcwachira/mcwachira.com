// Run with node --test scripts/audit-tests.mjs. No production services are called.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { loader } from './test-loader.mjs';

const markdown = (extra = '', body = '## Details\n\nA useful article.\n\n- First\n- Second\n\n[Docs](https://example.com)\n\n```js\nconst answer = 42;\n```') => `---\ntitle: Test article\nslug: canonical-slug\ndescription: Test description\ndate: 2026-11-01\npublished: true\n${extra}\n---\n${body}`;
const parse = loader()('src/lib/writing/parse.ts');

test('frontmatter accepts unquoted YAML dates and missing optional fields', () => {
  const article = parse.parseMarkdown(markdown(), 'markdown', 'different-file.md');
  assert.equal(article.frontmatter.date, '2026-11-01T00:00:00.000Z');
  assert.deepEqual(article.frontmatter.tags, []);
  assert.equal(article.frontmatter.coverImage, undefined);
});
test('legacy writing frontmatter keeps numeric reading time, escaped apostrophes, and filename-derived slugs safe', () => {
  const legacy = "---\ndate: '2024-09-27'\ntitle: 'Mastering lead management'\ncategory: 'Zoho'\nimage: '/images/articles/article-12.png'\ndescription: 'Zoho CRM\\'s automation and workflow features.'\ntimeToRead: 5\n---\n\nArticle body.";
  const article = parse.parseMarkdown(legacy, 'mdx', 'Building-Secure-Forms.mdx');
  assert.equal(article.frontmatter.slug, 'building-secure-forms');
  assert.equal(article.frontmatter.description, "Zoho CRM's automation and workflow features.");
  assert.equal(article.frontmatter.readTime, '5 min read');
  assert.equal(article.frontmatter.coverImage, '/images/articles/article-12.png');
  assert.equal(article.frontmatter.published, false);
});
test('malformed YAML and invalid required fields fail validation', () => {
  assert.throws(() => parse.parseMarkdown('---\ntitle: [broken\n---\ntext', 'markdown'));
  assert.throws(() => parse.parseMarkdown(markdown().replace('2026-11-01', 'not-a-date'), 'markdown'));
});
test('JavaScript frontmatter is rejected without execution', () => {
  globalThis.__auditExecuted = false;
  assert.throws(() => parse.parseMarkdown('---javascript\n(globalThis.__auditExecuted = true, {})\n---\ntext', 'markdown'));
  assert.equal(globalThis.__auditExecuted, false);
  delete globalThis.__auditExecuted;
});

function writingFixture({ status = 200, token, files = { 'unrelated-filename.mdx': markdown(), 'draft.md': markdown().replace('published: true', 'published: false'), 'broken.md': '---\ntitle: [broken\n---\ntext' } } = {}) {
  const requests = [];
  const config = { owner: 'fixture-owner', name: 'fixture-repo', branch: 'feature/articles', token };
  const load = loader({ './config': {
    getRepoConfig: () => config,
    getApiBaseUrl: () => 'https://api.github.com/repos/fixture-owner/fixture-repo',
    getRawBaseUrl: () => 'https://raw.githubusercontent.com/fixture-owner/fixture-repo/feature%2Farticles',
    getHeaders: () => token ? { Authorization: 'Bearer fixture-token' } : {},
  } });
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    if (status !== 200) return new Response('', { status });
    if (url.includes('/contents/posts?')) return Response.json(Object.keys(files).map(name => ({ type: 'file', name })));
    const filename = decodeURIComponent(url.split('/').at(-1).split('?')[0]);
    return new Response(files[filename] ?? '', { status: files[filename] ? 200 : 404 });
  };
  return { api: load('src/lib/writing/fetch.ts'), requests, restore: () => { globalThis.fetch = original; } };
}
test('writing filters drafts, isolates malformed files, and resolves frontmatter slugs', async () => {
  const fixture = writingFixture();
  try {
    const articles = await fixture.api.getAllArticles();
    assert.equal(articles.length, 1);
    assert.equal(articles[0].slug, 'canonical-slug');
    assert.equal((await fixture.api.getArticleBySlug('canonical-slug')).format, 'mdx');
    assert.equal(await fixture.api.getArticleBySlug('missing'), null);
    assert.equal(await fixture.api.getArticleBySlug('../escape'), null);
    assert.ok(fixture.requests[0].url.endsWith('?ref=feature%2Farticles'));
    assert.equal(await fixture.api.getArticleBySlug('draft'), null);
  } finally { fixture.restore(); }
});
test('private GitHub content uses authenticated raw Contents API on configured branch', async () => {
  const fixture = writingFixture({ token: 'fixture-token' });
  try {
    await fixture.api.getAllArticles();
    assert.ok(fixture.requests.every(r => r.url.includes('api.github.com') && r.url.includes('?ref=feature%2Farticles')));
    assert.ok(fixture.requests.every(r => r.options.headers.Authorization === 'Bearer fixture-token'));
  } finally { fixture.restore(); }
});
for (const [status, code] of [[401,'AUTH_ERROR'],[403,'AUTH_ERROR'],[404,'NOT_FOUND'],[429,'RATE_LIMITED'],[503,'UPSTREAM_ERROR']]) {
  test(`GitHub ${status} propagates typed ${code} without leaking response bodies`, async () => {
    const fixture = writingFixture({ status });
    try { await assert.rejects(fixture.api.getAllArticles(), error => error.code === code); } finally { fixture.restore(); }
  });
}
test('missing writing configuration returns an empty index', async () => {
  const api = loader({ './config': { getRepoConfig: () => null } })('src/lib/writing/fetch.ts');
  assert.deepEqual(await api.getAllArticles(), []);
});
test('project optional arrays default safely and unsafe URLs fail validation', () => {
  const { caseStudyDataSchema, engineeringDataSchema } = loader()('src/lib/project-data.ts');
  assert.deepEqual(caseStudyDataSchema.parse({}).technologies, []);
  assert.deepEqual(engineeringDataSchema.parse({}).categories, []);
  assert.throws(() => engineeringDataSchema.parse({ github: 'javascript:alert(1)' }));
  assert.equal(engineeringDataSchema.parse({ image: '/images/projects/demo.webp', imageAlt: 'Dashboard preview' }).image, '/images/projects/demo.webp');
  assert.throws(() => engineeringDataSchema.parse({ image: 'https://example.com/demo.webp' }));
  assert.throws(() => engineeringDataSchema.parse({ image: '/images/../secret.webp' }));
});
test('ZohoArmco application projects stay complete and correctly configured', () => {
  const { zohoArmcoProjects } = loader()('src/data/site.ts');
  const expectedSlugs = [
    'zoho-armco-middleware',
    'zoho-armco-gateway',
    'zoho-armco-dashboard',
  ];
  assert.deepEqual(zohoArmcoProjects.map(project => project.slug), expectedSlugs);
  for (const project of zohoArmcoProjects) {
    assert.equal(project.statusLabel, 'Completed · Production');
    assert.equal(project.provenance, 'Enterprise client project');
    assert.equal(project.state, 'published');
    assert.equal(project.featured, true);
    assert.equal(project.currentBuild, false);
    assert.equal(project.verification, 'verified');
    assert.deepEqual(project.categories, ['Business Systems', 'Full-Stack', 'Client Work']);
    const expectedOrder = expectedSlugs.indexOf(project.slug) - 3;
    assert.equal(project.featuredOrder, expectedOrder);
    assert.equal(project.sortOrder, expectedOrder);
    assert.equal(project.caseStudy.relatedSlugs.length, 2);
    assert.deepEqual([...project.caseStudy.relatedSlugs].sort(), expectedSlugs.filter(slug => slug !== project.slug).sort());
  }

  const dashboard = zohoArmcoProjects.find(project => project.slug === 'zoho-armco-dashboard');
  assert.equal(dashboard.live, 'https://zoho-armco-dashboard.vercel.app');
  assert.equal(dashboard.image, '/images/projects/zoho-armco/dashboard-overview.webp');
  assert.equal(dashboard.imageAlt, 'ZohoArmco Dashboard interface showing fiscalization operations, document monitoring and system navigation; live operational diagnostics are redacted.');
  assert.equal(dashboard.accessNote, 'Completed production application — authorized access required.');
});

const zohoArmcoSqlUrl = new URL('../docs/supabase/zoho-armco-projects.sql', import.meta.url);
test('local ZohoArmco publication SQL stays synchronized with application projects', {
  skip: existsSync(zohoArmcoSqlUrl) ? false : 'The SQL file is intentionally ignored locally and is unavailable in this checkout.',
}, () => {
  const { zohoArmcoProjects } = loader()('src/data/site.ts');
  const sql = readFileSync(zohoArmcoSqlUrl, 'utf8');
  const rows = sql.split(/\r?\n/).filter(line => /^\s+\('zoho-armco-.*', 'engineering', 'published',/.test(line)).map(line => {
    const match = line.match(/^\s+\('([^']+)', '([^']+)', 'engineering', 'published', (true|false), (-?\d+), (true|false), (-?\d+), '((?:[^']|'')*)'::jsonb\),?$/);
    assert.ok(match, `Could not parse SQL row: ${line.slice(0, 80)}`);
    return {
      slug: match[1],
      title: match[2],
      featured: match[3] === 'true',
      featuredOrder: Number(match[4]),
      currentBuild: match[5] === 'true',
      sortOrder: Number(match[6]),
      data: JSON.parse(match[7].replace(/''/g, "'")),
    };
  });
  const sourceRows = zohoArmcoProjects.map((project) => {
    const { slug, title, featured, featuredOrder, sortOrder, currentBuild, state, ...data } = project;
    assert.equal(state, 'published');
    return { slug, title, featured, featuredOrder, currentBuild, sortOrder, data };
  });
  assert.deepEqual(rows, sourceRows);
  assert.match(sql, /coalesce\(public\.projects\.data, '\{\}'::jsonb\) \|\| excluded\.data/);
});
test('rate limiter blocks requests and expires the window', () => {
  const { consumeRateLimit } = loader()('src/lib/rate-limit.ts');
  assert.equal(consumeRateLimit('fixture', 2, 1000, 0).allowed, true);
  assert.equal(consumeRateLimit('fixture', 2, 1000, 1).allowed, true);
  assert.equal(consumeRateLimit('fixture', 2, 1000, 2).allowed, false);
  assert.equal(consumeRateLimit('fixture', 2, 1000, 1001).allowed, true);
});
for (const [name, user, role] of [['anonymous',null,false],['non-admin',{id:'fixture-user'},false],['admin',{id:'fixture-user'},true]]) {
  test(`authorization ${name}`, async () => {
    const client = { auth: { getUser: async () => ({ data: { user } }) }, rpc: async () => ({ data: role }) };
    const { getAdminClient } = loader({ './server': { createClient: async () => client } })('src/integrations/supabase/admin.ts');
    if (role) assert.equal(await getAdminClient(), client);
    else await assert.rejects(getAdminClient(), /required/);
  });
}
function contactFixture({ duplicate = false, databaseError = false, emailFailure = false, configuredEmail = false, notificationOverride = true, secretKeyConfigured = true } = {}) {
  const persisted = [];
  const emails = [];
  const oldEnv = Object.fromEntries(['RESEND_API_KEY','CONTACT_NOTIFICATION_EMAIL','RESEND_FROM_EMAIL','SUPABASE_SECRET_KEY'].map(key => [key,process.env[key]]));
  for (const key of Object.keys(oldEnv)) {
    if (key === 'SUPABASE_SECRET_KEY' && secretKeyConfigured) process.env[key] = 'sb_secret_fixture-never-real';
    else if (configuredEmail && key !== 'SUPABASE_SECRET_KEY' && (key !== 'CONTACT_NOTIFICATION_EMAIL' || notificationOverride)) process.env[key] = key === 'RESEND_FROM_EMAIL' ? 'Charles <sender@example.test>' : key === 'CONTACT_NOTIFICATION_EMAIL' ? 'admin@example.test' : 'fixture';
    else delete process.env[key];
  }
  const client = { from: table => {
    assert.equal(table,'contact_messages');
    return { insert: async data => {
      assert.ok(!Object.hasOwn(data,'read'));
      persisted.push(data);
      return { error: duplicate ? { code:'23505', details:'Key (id) already exists' } : databaseError ? {code:'42501'} : null };
    }, update: () => ({ eq: async () => ({ error: null }) }) };
  } };
  const api = loader({
    'next/headers': { cookies: async () => ({ get: () => ({value:'fixture-csrf'}) }), headers: async () => new Headers() },
    '@/integrations/supabase/privileged': { createPrivilegedClient: () => {
      if (!process.env.SUPABASE_SECRET_KEY) throw new Error('Server-side Supabase secret key is not configured.');
      return client;
    } },
    'resend': { Resend: class { emails = { send: async data => { emails.push(data); if(emailFailure) throw new Error('fixture'); return { data:{ id:'fixture-email-id' }, error:null }; } }; } },
  })('src/app/contact/actions.ts');
  return { api, persisted, emails, restore: () => { for(const [key,value] of Object.entries(oldEnv)) { if(value === undefined) delete process.env[key]; else process.env[key] = value; } } };
}
const contactInput = { name:'Fixture User', email:'fixture@example.test', message:'This is a sufficiently detailed fixture message.', csrfToken:'fixture-csrf', submissionId:'11111111-1111-4111-a111-111111111111' };
test('contact rejects missing CSRF and invalid fields without database calls', async () => {
  const f = contactFixture();
  try {
    assert.equal((await f.api.submitContactMessage({...contactInput,csrfToken:undefined})).ok,false);
    const result = await f.api.submitContactMessage({...contactInput,email:'invalid',message:'short'});
    assert.ok(result.fieldErrors.email && result.fieldErrors.message);
    assert.equal(f.persisted.length,0);
  } finally { f.restore(); }
});
for (const [name, options] of [['email unconfigured',{}],['email failure',{configuredEmail:true,emailFailure:true}],['email sent',{configuredEmail:true}],['duplicate',{duplicate:true}],['storage denied',{databaseError:true}]]) {
  test(`contact persistence: ${name}`, async () => {
    const f = contactFixture(options);
    try {
      const result = await f.api.submitContactMessage(contactInput);
      assert.equal(result.ok,!options.databaseError);
      assert.equal(f.persisted.length,1);
      if (result.ok) assert.equal(result.emailAccepted,!!options.configuredEmail && !options.emailFailure);
      if (options.databaseError || !options.configuredEmail) assert.equal(f.emails.length,0);
      if (options.configuredEmail && !options.emailFailure) assert.equal(f.emails.length,1);
      if (options.duplicate && options.configuredEmail) assert.equal(f.emails.length,1);
    } finally { f.restore(); }
  });
}
test('contact retries use identical row IDs and excessive submissions are limited', async () => {
  const f = contactFixture();
  try {
    await f.api.submitContactMessage(contactInput);
    await f.api.submitContactMessage(contactInput);
    assert.equal(f.persisted[0].id,f.persisted[1].id);
    for(let i=0;i<3;i++) await f.api.submitContactMessage({...contactInput,submissionId:crypto.randomUUID()});
    const result = await f.api.submitContactMessage(contactInput);
    assert.match(result.message,/Too many/);
    assert.equal(f.persisted.length,5);
  } finally { f.restore(); }
});
test('contact notification defaults to the email extracted from the verified sender', async () => {
  const f = contactFixture({ configuredEmail:true, notificationOverride:false });
  try {
    const result = await f.api.submitContactMessage(contactInput);
    assert.equal(result.ok,true);
    assert.equal(result.emailAccepted,true);
    assert.equal(f.emails.length,1);
    assert.equal(f.emails[0].to,'sender@example.test');
    assert.match(f.emails[0].text, /\/admin\/messages\?message=[\da-f-]{36}/i);
  } finally { f.restore(); }
});

test('contact submission fails closed when server-only database credentials are unavailable', async () => {
  const f = contactFixture({ secretKeyConfigured: false, configuredEmail: true });
  try {
    const result = await f.api.submitContactMessage(contactInput);
    assert.equal(result.ok, false);
    assert.equal(f.persisted.length, 0);
    assert.equal(f.emails.length, 0);
  } finally { f.restore(); }
});

test('admin contact reply uses persisted idempotency, inbound Reply-To and Resend acceptance state', async () => {
  const oldEnv = Object.fromEntries(['RESEND_API_KEY', 'RESEND_FROM_EMAIL', 'RESEND_INBOUND_EMAIL'].map(key => [key, process.env[key]]));
  process.env.RESEND_API_KEY = 'fixture-key';
  process.env.RESEND_FROM_EMAIL = 'Charles <verified@example.test>';
  process.env.RESEND_INBOUND_EMAIL = 'replies@example.test';
  const replies = [];
  const sent = [];
  let failMessageStatusUpdate = false;
  const message = { id: '11111111-1111-4111-a111-111111111111', email: 'visitor@example.test' };
  const makeQuery = (table) => {
    const query = { operation: 'select', filters: [], values: null, selection: null };
    query.select = (selection) => { query.selection = selection; return query; };
    query.eq = (column, value) => { query.filters.push([column, value]); return query; };
    query.order = () => query;
    query.insert = (values) => { query.operation = 'insert'; query.values = values; return query; };
    query.update = (values) => { query.operation = 'update'; query.values = values; return query; };
    query.matches = (row) => query.filters.every(([column, value]) => row[column] === value);
    query.execute = async () => {
      if (table === 'contact_messages') {
        if (query.operation === 'select') return { data: query.matches(message) ? message : null, error: null };
        if (query.operation === 'update' && failMessageStatusUpdate) return { data: null, error: { message: 'fixture status update failure' } };
        if (query.operation === 'update') return { data: query.matches(message) ? { ...message, ...query.values } : null, error: null };
      }
      if (table === 'contact_message_replies') {
        if (query.operation === 'select') return { data: replies.find(query.matches) ?? null, error: null };
        if (query.operation === 'insert') {
          if (replies.some((row) => row.idempotency_key === query.values.idempotency_key)) return { data: null, error: { code: '23505' } };
          const row = { id: `reply-${replies.length + 1}`, ...query.values };
          replies.push(row);
          return { data: { id: row.id }, error: null };
        }
        if (query.operation === 'update') {
          const row = replies.find(query.matches);
          if (row) Object.assign(row, query.values);
          return { data: row ? { id: row.id } : null, error: null };
        }
      }
      return { data: null, error: null };
    };
    query.maybeSingle = () => query.execute();
    query.single = () => query.execute();
    query.then = (resolve, reject) => query.execute().then(resolve, reject);
    return query;
  };
  const supabase = {
    auth: { getUser: async () => ({ data: { user: { id: 'admin-user' } }, error: null }) },
    from: (table) => makeQuery(table),
  };
  const api = loader({
    '@/integrations/supabase/admin': { getAdminClient: async () => supabase },
    'next/cache': { revalidatePath() {} },
    resend: { Resend: class { emails = { send: async (payload, options) => { sent.push({ payload, options }); return { data: { id: 'provider-email-1' }, error: null }; } }; } },
  })('src/lib/contact-admin.actions.ts');
  const input = {
    contactMessageId: message.id,
    idempotencyKey: '22222222-2222-4222-a222-222222222222',
    subject: 'Re: Your enquiry',
    body: 'Thanks for contacting me.',
  };
  try {
    const first = await api.sendContactReply(input);
    assert.equal(first.ok, true);
    assert.equal(first.status, 'accepted');
    failMessageStatusUpdate = true;
    const partial = await api.sendContactReply(input);
    assert.equal(partial.ok, true);
    assert.equal(partial.duplicate, true);
    assert.equal(partial.inboxUpdated, false);
    assert.equal(partial.cacheInvalidated, true);
    failMessageStatusUpdate = false;
    const repeated = await api.sendContactReply(input);
    assert.equal(repeated.duplicate, true);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].payload.to, message.email);
    assert.equal(sent[0].payload.from, 'Charles <verified@example.test>');
    assert.equal(sent[0].payload.replyTo, 'replies@example.test');
    assert.equal(sent[0].options.idempotencyKey, input.idempotencyKey);
    assert.equal(replies[0].status, 'accepted');
    assert.equal(replies[0].provider_message_id, 'provider-email-1');
    await assert.rejects(api.sendContactReply({ ...input, body: 'Different content with the same token.' }), /already used/);
    assert.equal(sent.length, 1);
  } finally {
    for (const [key, value] of Object.entries(oldEnv)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
test('safe MDX renders Markdown and a trusted static component, rejects scripts and expressions', async () => {
  const { compileMDX } = await import('next-mdx-remote/rsc');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { restrictMdx } = loader()('src/lib/writing/safe-mdx.ts');
  const options = {blockJS:true,mdxOptions:{remarkPlugins:[restrictMdx]}};
  const { content } = await compileMDX({ source:'## Heading\n\n- First\n- Second\n\n```js\nconst n = 1\n```',options });
  const html = renderToStaticMarkup(content);
  assert.match(html,/<h2>Heading/);
  assert.match(html,/<li>First/);
  assert.match(html,/language-js/);
  const { Callout } = loader()('src/components/writing/mdx-components.tsx');
  const callout = await compileMDX({ source:'<Callout type="note" title="Fixture">Safe static content</Callout>', components:{Callout},options });
  assert.match(renderToStaticMarkup(callout.content),/Safe static content/);
  for (const source of ['{globalThis.__auditExecuted = true}','<script>alert(1)</script>','<a href="javascript:alert(1)">bad</a>','[bad](javascript:alert%281%29)','<Unknown />','<div onClick="alert(1)" />','<div className="fixed inset-0" />','import X from "bad"\n\n# Hi']) {
    await assert.rejects(compileMDX({source,options}));
  }
});

const deniedAdmin = { getAdminClient: async () => { throw new Error('Administrator access required.'); } };
const projectPayload = {slug:'fixture',title:'Fixture',kind:'engineering',state:'draft',verification:'needs-review',featured:false,featured_order:0,current_build:false,sort_order:0,data:{}};
for (const [file, actions] of [
  ['src/lib/projects.actions.ts', [['getProject','fixture'],['saveProject',{project:projectPayload}],['deleteProject','fixture']]],
  ['src/lib/posts.actions.ts', [['getPost','fixture'],['savePost',{}],['deletePost','fixture']]],
  ['src/app/admin/posts/actions.ts', [['savePost',{}],['deletePost',{id:'fixture'}]]],
  ['src/lib/settings.actions.ts', [['updateSettings',{homeTitle:'',homeDescription:'',ogTitle:'',ogDescription:''}]]],
  ['src/lib/contact-admin.actions.ts', [['listMessages'],['setMessageStatus',{id:'fixture',status:'read'}],['deleteMessage',{id:'fixture'}]]],
]) {
  for (const [action,input] of actions) {
    test(`${file} ${action} independently denies non-admin operations`, async () => {
      const api = loader({'@/integrations/supabase/admin':deniedAdmin})(file);
      await assert.rejects(api[action](input), /Administrator access required/);
    });
  }
}
for (const file of ['src/app/admin/page.tsx','src/app/admin/projects/page.tsx','src/app/admin/posts/page.tsx','src/app/admin/settings/page.tsx','src/app/admin/projects/[id]/page.tsx','src/app/admin/posts/[id]/page.tsx']) {
  test(`${file} protects its own read/editor`,async () => {
    const api = loader({'@/integrations/supabase/admin':deniedAdmin})(file);
    await assert.rejects(api.default({params:Promise.resolve({id:'new'})}),/Administrator access required/);
  });
}
test('public content without Supabase uses verified repository projects and profile fallbacks without static drafts', async () => {
  const previous = Object.fromEntries(['NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'].map(key=>[key,process.env[key]]));
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  try {
    const api=loader()('src/lib/content.functions.ts');
    const rows=await api.listProjects();
    assert.ok(rows.some(project=>project.slug==='zoho-armco-middleware'));
    assert.ok(rows.some(project=>project.slug==='zoho-armco-gateway'));
    assert.ok(rows.some(project=>project.slug==='zoho-armco-dashboard'));
    assert.ok(!rows.some(project=>project.slug==='swift-invoice'||project.slug==='campaign-fiti'));
    assert.ok((await api.listExperiences()).length>0);
    assert.ok((await api.listSkills()).length>0);
    assert.equal(await api.getSettings(),null);
  } finally {for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});
test('configured empty Supabase project results remain empty instead of republishing repository fallbacks', async () => {
  const previous = Object.fromEntries(['NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'].map(key=>[key,process.env[key]]));
  process.env.NEXT_PUBLIC_SUPABASE_URL='https://fixture.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY='fixture-publishable-key';
  const query={select(){return this},eq(){return this},order(){return this},then(resolve,reject){return Promise.resolve({data:[],error:null}).then(resolve,reject)}};
  try {
    const api=loader({'@supabase/supabase-js':{createClient:()=>({from:()=>query})}})('src/lib/content.functions.ts');
    assert.deepEqual(await api.listProjects(),[]);
  } finally {for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});

test('post metadata preserves basic CRUD and blocks unsupported metadata before writes', async () => {
  const {postMetadataPayload}=loader()('src/lib/post-metadata.ts');
  const client={from:()=>({select:()=>({limit:async()=>({error:{code:'42703'}})})})};
  assert.deepEqual(await postMetadataPayload(client,[],false),{});
  await assert.rejects(postMetadataPayload(client,['typescript'],false),/pending database migration/);
  await assert.rejects(postMetadataPayload(client,[],true),/pending database migration/);
  const migrated={from:()=>({select:()=>({limit:async()=>({error:null})})})};
  assert.deepEqual(await postMetadataPayload(migrated,['typescript'],true),{tags:['typescript'],featured:true});
});
test('project saves verification in JSON and retains additional JSON fields', async () => {
  let persisted;
  const client={from:()=>({insert:payload=>{persisted=payload;return{select:()=>({single:async()=>({data:{slug:payload.slug},error:null})})}}})};
  const api=loader({'@/integrations/supabase/admin':{getAdminClient:async()=>client}})('src/lib/projects.actions.ts');
  await api.saveProject({project:{...projectPayload,data:{customField:'preserved',live:'https://zoho-armco-dashboard.vercel.app',image:'/images/projects/zoho-armco/dashboard-overview.webp',imageAlt:'Dashboard screenshot',accessNote:'Authorized access required.'}}});
  assert.ok(!Object.hasOwn(persisted,'verification'));
  assert.equal(persisted.data.verification,'needs-review');
  assert.equal(persisted.data.customField,'preserved');
  assert.equal(persisted.data.live,'https://zoho-armco-dashboard.vercel.app');
  assert.equal(persisted.data.image,'/images/projects/zoho-armco/dashboard-overview.webp');
  assert.equal(persisted.data.imageAlt,'Dashboard screenshot');
  assert.equal(persisted.data.accessNote,'Authorized access required.');
});
test('GitHub post creation uses configured branch and server-authenticated contents write', async () => {
  const envKeys=['WRITING_REPO_OWNER','WRITING_REPO_NAME','WRITING_REPO_BRANCH','GITHUB_TOKEN'];
  const previous=Object.fromEntries(envKeys.map(key=>[key,process.env[key]]));
  const oldFetch=globalThis.fetch;
  process.env.WRITING_REPO_OWNER='fixture-owner';
  process.env.WRITING_REPO_NAME='fixture-writing';
  process.env.WRITING_REPO_BRANCH='fixture-branch';
  process.env.GITHUB_TOKEN='fixture-server-token';
  let write;
  globalThis.fetch=async (url,init={})=>{
    if(String(url).includes('/contents/posts?')) return new Response('[]',{status:200});
    if(init.method==='PUT') { write={url:String(url),init}; return new Response(JSON.stringify({content:{sha:'created-sha'}}),{status:201}); }
    return new Response('{}',{status:404});
  };
  try {
    const api=loader({'@/integrations/supabase/admin':{getAdminClient:async()=>({})}})('src/app/admin/posts/actions.ts');
    const result=await api.savePost({title:'Fixture',slug:'fixture',description:'Fixture article',date:'2026-12-20',updatedAt:'',tags:[],published:false,coverImage:'',category:'',readTime:'',seoTitle:'',seoDescription:'',body:'Body',format:'markdown'});
    assert.deepEqual(result,{id:'fixture',previousId:undefined,sha:'created-sha',cacheInvalidated:true,indexNow:{submitted:false,reason:'disabled'}});
    assert.match(write.url,/contents\/posts\/fixture\.md$/);
    const payload=JSON.parse(write.init.body);
    assert.equal(payload.branch,'fixture-branch');
    assert.equal(payload.message,'content(posts): create fixture');
    assert.equal(write.init.headers.Authorization,'Bearer fixture-server-token');
    assert.match(Buffer.from(payload.content,'base64').toString('utf8'),/published: false/);
  } finally {
    globalThis.fetch=oldFetch;
    for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
  }
});
test('robots gives search crawlers public access and keeps AI training disabled', () => {
  const robots = loader()('src/app/robots.ts').default();
  const groups = new Map(robots.rules.map(rule => [rule.userAgent, rule]));
  assert.equal(robots.sitemap, 'https://www.mcwachira.com/sitemap.xml');
  for (const agent of ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'PerplexityBot', 'Claude-SearchBot', 'Applebot']) {
    assert.equal(groups.get(agent).allow, '/');
    assert.deepEqual(groups.get(agent).disallow, ['/admin', '/admin/', '/api', '/api/']);
  }
  for (const agent of ['ChatGPT-User', 'Perplexity-User', 'Claude-User']) {
    assert.equal(groups.get(agent).allow, '/');
    assert.deepEqual(groups.get(agent).disallow, ['/admin', '/admin/', '/api', '/api/']);
  }
  for (const agent of ['GPTBot', 'ClaudeBot', 'CCBot', 'Google-Extended', 'Applebot-Extended']) {
    assert.equal(groups.get(agent).disallow, '/');
  }
  assert.deepEqual(groups.get('*').disallow, ['/admin', '/admin/', '/api', '/api/']);
  assert.equal(groups.get('*').allow, '/');
});
test('sitemap uses canonical public routes and only supplies article lastmod when updatedAt exists', async () => {
  const sitemap = loader({
    '@/lib/content.functions': { listProjects: async () => [
      { slug: 'published-project', title: 'Published project', data: { summary: 'A verified project description.' }, featured: true, updated_at: '2026-12-20T12:00:00.000Z' },
      { slug: 'test-project', title: 'test', data: { summary: '' }, featured: false, updated_at: '' },
    ] },
    '@/lib/writing': {
      getAllArticles: async () => [
        { slug: 'updated-article', published: true, date: '2026-11-01', updatedAt: '2026-12-21' },
        { slug: 'no-update-date', published: true, date: '2026-10-01' },
      ],
      GitHubContentError: class GitHubContentError extends Error {},
    },
  })('src/app/sitemap.ts').default;
  const urls = await sitemap();
  assert.ok(urls.some(item => item.url === 'https://www.mcwachira.com'));
  assert.ok(urls.some(item => item.url === 'https://www.mcwachira.com/work/published-project'));
  assert.ok(urls.some(item => item.url === 'https://www.mcwachira.com/writing/updated-article' && item.lastModified));
  assert.ok(urls.some(item => item.url === 'https://www.mcwachira.com/writing/no-update-date' && item.lastModified === undefined));
  assert.ok(!urls.some(item => item.url.endsWith('/work/test-project')));
  assert.ok(urls.every(item => item.url === 'https://www.mcwachira.com' || item.url.startsWith('https://www.mcwachira.com/')));
  assert.ok(urls.every(item => !/\/(?:admin|auth|api)(?:\/|$)/.test(new URL(item.url).pathname)));
});
test('public queries explicitly filter publication flags', async () => {
  const previous = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const previousKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL='https://fixture.example.test';
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY='fixture';
  const filters=[];
  const orderCalls=[];
  const {zohoArmcoProjects}=loader()('src/data/site.ts');
  const publishedRows=zohoArmcoProjects.map(project=>({
    slug:project.slug,title:project.title,kind:'engineering',data:Object.fromEntries(Object.entries(project).filter(([key])=>!['slug','title','kind','featured','featuredOrder','sortOrder','currentBuild','verification','state'].includes(key))),
    featured:project.featured,featured_order:project.featuredOrder,current_build:project.currentBuild,sort_order:project.sortOrder,state:project.state,updated_at:'',
  }));
  for(let index=0;index<11;index++) publishedRows.push({slug:`existing-${index+1}`,title:`Existing ${index+1}`,kind:'engineering',data:{},featured:false,featured_order:20+index,current_build:false,sort_order:index+1,state:'published',updated_at:''});
  const dbRows=[...publishedRows,{slug:'draft-a',title:'Draft A',kind:'engineering',data:{},featured:false,featured_order:30,current_build:false,sort_order:17,state:'draft',updated_at:''},{slug:'draft-b',title:'Draft B',kind:'engineering',data:{},featured:false,featured_order:31,current_build:false,sort_order:18,state:'draft',updated_at:''}];
  const client={from:table=>{
    const localFilters=[];const localOrders=[];
    const query={select:()=>query,eq:(field,value)=>{filters.push([field,value]);localFilters.push([field,value]);return query;},order:(field,options)=>{orderCalls.push([field,options]);localOrders.push([field,options]);return query;},then(resolve,reject){let rows=table==='projects'?dbRows:[];for(const [field,value] of localFilters) rows=rows.filter(row=>row[field]===value);for(const [field] of [...localOrders].reverse()) rows=[...rows].sort((a,b)=>String(a[field]).localeCompare(String(b[field]),undefined,{numeric:true}));return Promise.resolve({data:rows,error:null}).then(resolve,reject);}};
    return query;
  }};
  try {
    const api=loader({'@supabase/supabase-js':{createClient:()=>client}})('src/lib/content.functions.ts');
    const rows=await api.listProjects(); await api.listExperiences(); await api.listSkills();
    assert.deepEqual(filters,[['state','published'],['is_published',true],['is_published',true]]);
    assert.deepEqual(orderCalls.slice(0,2),[['sort_order',{ascending:true}],['slug',{ascending:true}]]);
    assert.equal(rows.length,14);
    assert.equal(rows.some(row=>row.state==='draft'),false);
    const {toBuild}=loader()('src/lib/content.ts');
    const {sortEngineeringProjects}=loader()('src/lib/project-order.ts');
    const ordered=sortEngineeringProjects(rows.filter(row=>row.kind==='engineering').map(toBuild));
    assert.deepEqual(ordered.slice(0,3).map(project=>project.slug),['zoho-armco-middleware','zoho-armco-gateway','zoho-armco-dashboard']);
    assert.equal(new Set(rows.map(row=>row.slug)).size,rows.length);
  } finally {
    for(const [key,value] of [['NEXT_PUBLIC_SUPABASE_URL',previous],['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',previousKey]]) {
      if(value===undefined) delete process.env[key]; else process.env[key]=value;
    }
  }
});

test('admin inbox applies search, status, sorting, pagination and conversation reads on the server', async () => {
  const messages = Array.from({ length: 45 }, (_, index) => ({
    id: `message-${index + 1}`,
    name: `Ada ${index + 1}`,
    email: `ada${index + 1}@example.test`,
    message: `Request ${index + 1}`,
    status: index % 2 === 0 ? 'new' : 'read',
    created_at: new Date(Date.UTC(2026, 11, 27, 0, 0, index)).toISOString(),
  }));
  const replies = [{ id: 'reply-21', contact_message_id: 'message-21', recipient: 'ada21@example.test', subject: 'Re', body: 'Reply', status: 'accepted', provider_message_id: 'provider-21', failure_code: null, created_at: '2026-12-27T00:01:00Z', accepted_at: '2026-12-27T00:01:00Z' }];
  const inboundReplies = [{ id: 'inbound-21', contact_message_id: 'message-21', provider_email_id: 'email-21', from_email: 'ada21@example.test', subject: 'Re: Re', body: 'Thanks', received_at: '2026-12-27T00:02:00Z' }];
  const requests = [];
  const client = {
    from(table) {
      const request = { table, filters: [], orders: [], selected: null, range: null, ids: null, or: null, maximum: null, head: false };
      const query = {
        select(columns, options = {}) { request.selected = columns; request.head = options.head ?? false; return query; },
        order(column, options) { request.orders.push([column, options]); return query; },
        range(first, last) { request.range = [first, last]; return query; },
        eq(column, value) { request.filters.push([column, value]); return query; },
        or(value) { request.or = value; return query; },
        in(column, values) { assert.equal(column, 'contact_message_id'); request.ids = values; return query; },
        limit(value) { request.maximum = value; return query; },
        then(resolve, reject) { return execute().then(resolve, reject); },
      };
      async function execute() {
        requests.push(request);
        let data = table === 'contact_messages' ? messages : table === 'contact_message_replies' ? replies : inboundReplies;
        for (const [column, value] of request.filters) data = data.filter(row => row[column] === value);
        if (request.ids) data = data.filter(row => request.ids.includes(row.contact_message_id));
        const count = data.length;
        if (request.head) return { data: null, count, error: null };
        if (request.range) data = data.slice(request.range[0], request.range[1] + 1);
        if (request.maximum) data = data.slice(0, request.maximum);
        return { data, count, error: null };
      }
      return query;
    },
  };
  const api = loader({ '@/integrations/supabase/admin': { getAdminClient: async () => client } })('src/lib/contact-admin.actions.ts');
  const result = await api.listMessages({ page: 2, status: 'new', search: 'Ada 21', sort: 'oldest' });
  const pageRead = requests.find(request => request.table === 'contact_messages' && request.range);
  assert.deepEqual(pageRead.range, [20, 39]);
  assert.deepEqual(pageRead.orders.map(([column, options]) => [column, options.ascending]), [['created_at', true], ['id', true]]);
  assert.equal(pageRead.filters[0][1], 'new');
  assert.match(pageRead.or, /name\.ilike\.%Ada 21%/);
  assert.equal(result.messages.length, 3);
  const returnedIds = result.messages.map(message => message.id);
  for (const table of ['contact_message_replies', 'contact_message_inbound_replies']) {
    const read = requests.find(request => request.table === table);
    assert.deepEqual(read.ids, returnedIds, 'conversation data is scoped to the current message page');
  }
  assert.equal(result.total, 23);
  assert.equal(result.counts.all, 45);
  assert.equal(result.counts.new, 23);

  const targetMessageId = '11111111-1111-4111-a111-111111111111';
  await api.listMessages({ page: 1, search: targetMessageId });
  const directRead = requests.filter(request => request.table === 'contact_messages' && request.range).at(-1);
  assert.deepEqual(directRead.filters, [['id', targetMessageId]], 'message notification deep-links use an exact id filter');
  assert.equal(directRead.or, null, 'UUID lookup does not run the free-text search');
});
