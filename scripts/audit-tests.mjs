// Run with node --test scripts/audit-tests.mjs. No production services are called.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loader } from './test-loader.mjs';

const markdown = (extra = '', body = '## Details\n\nA useful article.\n\n- First\n- Second\n\n[Docs](https://example.com)\n\n```js\nconst answer = 42;\n```') => `---\ntitle: Test article\nslug: canonical-slug\ndescription: Test description\ndate: 2026-11-01\npublished: true\n${extra}\n---\n${body}`;
const parse = loader()('src/lib/writing/parse.ts');

test('frontmatter accepts unquoted YAML dates and missing optional fields', () => {
  const article = parse.parseMarkdown(markdown(), 'markdown', 'different-file.md');
  assert.equal(article.frontmatter.date, '2026-11-01T00:00:00.000Z');
  assert.deepEqual(article.frontmatter.tags, []);
  assert.equal(article.frontmatter.coverImage, undefined);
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
function contactFixture({ duplicate = false, databaseError = false, emailFailure = false, configuredEmail = false } = {}) {
  const persisted = [];
  const emails = [];
  const oldEnv = Object.fromEntries(['RESEND_API_KEY','CONTACT_NOTIFICATION_EMAIL','RESEND_FROM_EMAIL'].map(key => [key,process.env[key]]));
  for (const key of Object.keys(oldEnv)) {
    if (configuredEmail) process.env[key] = 'fixture'; else delete process.env[key];
  }
  const client = { from: table => {
    assert.equal(table,'contact_messages');
    return { insert: async data => {
      assert.ok(!Object.hasOwn(data,'read'));
      persisted.push(data);
      return { error: duplicate ? { code:'23505', details:'Key (id) already exists' } : databaseError ? {code:'42501'} : null };
    } };
  } };
  const api = loader({
    'next/headers': { cookies: async () => ({ get: () => ({value:'fixture-csrf'}) }), headers: async () => new Headers() },
    '@/integrations/supabase/server': { createClient: async () => client },
    'resend': { Resend: class { emails = { send: async data => { emails.push(data); if(emailFailure) throw new Error('fixture'); return { error:null }; } }; } },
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
      if (result.ok) assert.equal(result.emailSent,!!options.configuredEmail && !options.emailFailure);
      if (options.duplicate || options.databaseError) assert.equal(f.emails.length,0);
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
test('public content without Supabase uses profile fallbacks and exposes no static project drafts', async () => {
  const previous = process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  try {
    const api=loader()('src/lib/content.functions.ts');
    assert.deepEqual(await api.listProjects(),[]);
    assert.ok((await api.listExperiences()).length>0);
    assert.ok((await api.listSkills()).length>0);
    assert.equal(await api.getSettings(),null);
  } finally {if(previous===undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL=previous;}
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
  await api.saveProject({project:{...projectPayload,data:{customField:'preserved'}}});
  assert.ok(!Object.hasOwn(persisted,'verification'));
  assert.equal(persisted.data.verification,'needs-review');
  assert.equal(persisted.data.customField,'preserved');
});
test('post creation uses the deployed slug identifier and omits unavailable metadata', async () => {
  let persisted;
  const client={from:()=>({
    select:()=>({limit:async()=>({error:{code:'42703'}})}),
    insert:payload=>{persisted=payload;return{select:()=>({single:async()=>({data:{slug:payload.slug},error:null})})}},
  })};
  const api=loader({'@/integrations/supabase/admin':{getAdminClient:async()=>client}})('src/app/admin/posts/actions.ts');
  const result=await api.savePost({title:'Fixture',slug:'fixture',body:'Body',excerpt:'',category:'',tags:[],published_at:'',read_time:'',status:'draft',featured:false,seo_title:'',seo_description:''});
  assert.deepEqual(result,{id:'fixture'});
  assert.ok(!Object.hasOwn(persisted,'id')&&!Object.hasOwn(persisted,'tags')&&!Object.hasOwn(persisted,'featured'));
});
test('public queries explicitly filter publication flags', async () => {
  const previous = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const previousKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL='https://fixture.example.test';
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY='fixture';
  const filters=[];
  const chain={select:()=>chain,eq:(field,value)=>{filters.push([field,value]);return chain;},order:async()=>({data:[],error:null})};
  try {
    const api=loader({'@supabase/supabase-js':{createClient:()=>({from:()=>chain})}})('src/lib/content.functions.ts');
    await api.listProjects(); await api.listExperiences(); await api.listSkills();
    assert.deepEqual(filters,[['state','published'],['is_published',true],['is_published',true]]);
  } finally {
    for(const [key,value] of [['NEXT_PUBLIC_SUPABASE_URL',previous],['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',previousKey]]) {
      if(value===undefined) delete process.env[key]; else process.env[key]=value;
    }
  }
});
