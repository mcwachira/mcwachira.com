// Dependency-free browser checks against a separate Chromium/Edge CDP session.
// Launch a headless browser with --remote-debugging-port=9222 first.
import { mkdir, writeFile } from 'node:fs/promises';

const base = process.env.AUDIT_BASE_URL || 'http://localhost:3000';
const target = await fetch('http://127.0.0.1:9222/json/new?about:blank', { method: 'PUT' }).then(r => r.json());
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
let sequence = 0;
const pending = new Map();
const events = [];
socket.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data);
  if (message.id) {
    const entry = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
    else entry.resolve(message.result);
  } else if (['Runtime.exceptionThrown', 'Log.entryAdded', 'Network.loadingFailed'].includes(message.method)
      || (message.method === 'Runtime.consoleAPICalled' && ['warning','error'].includes(message.params.type))) {
    events.push(message);
  }
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++sequence;
  pending.set(id, { resolve, reject });
  socket.send(JSON.stringify({ id, method, params }));
});
const evaluate = async expression => {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text + ': ' + result.exceptionDetails.exception?.description);
  return result.result.value;
};
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const until = async (expression, timeout = 45000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await evaluate(expression)) return;
    await delay(100);
  }
  throw new Error('Timed out: ' + expression);
};
const viewport = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
const navigate = async path => {
  const previousTimeOrigin = await evaluate('performance.timeOrigin');
  await send('Page.navigate', { url: base + path });
  // Next can stream the visible page before readyState leaves "loading" in dev.
  // The heading is the rendered-route readiness signal this audit needs.
  const adminRoute = path === '/admin' || path.startsWith('/admin/');
  const newDocument = `performance.timeOrigin !== ${JSON.stringify(previousTimeOrigin)}`;
  const routeReady = adminRoute
    ? `${newDocument} && (location.pathname === ${JSON.stringify(path)} || location.pathname === '/auth' || document.body?.innerText.includes('unavailable')) && (document.body?.innerText.includes('unavailable') || !!document.querySelector("h1"))`
    : `${newDocument} && location.pathname === ${JSON.stringify(path)} && !!document.querySelector("h1")`;
  await until(routeReady);
  // Wait until React attaches the navigation handlers before exercising controls.
  if (path !== '/auth' && !adminRoute) {
    await until(`!!document.querySelector('button[aria-pressed="true"][aria-label$="theme"]')`);
  }
  await delay(400);
};
const click = async selector => {
  const point = await evaluate(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.getClientRects().length); if (!el) throw new Error('Missing control'); el.scrollIntoView({block:'center',behavior:'instant'}); const r = el.getBoundingClientRect(); return { x: r.x + r.width/2, y:r.y+r.height/2 }; })()`);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
  await delay(100);
};
const key = async (key, modifiers = 0) => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, modifiers, windowsVirtualKeyCode: key === 'Tab' ? 9 : key === 'Escape' ? 27 : undefined });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, modifiers });
  await delay(60);
};
await Promise.all([send('Page.enable'), send('Runtime.enable'), send('Log.enable'), send('Network.enable')]);
await mkdir('.audit/screenshots', { recursive: true });
const screenshot = async name => {
  const result = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(`.audit/screenshots/${name}.png`, Buffer.from(result.data, 'base64'));
};
const results = [];
const check = (name, pass, evidence) => {
  results.push({ name, pass, evidence });
  console.log(JSON.stringify(results.at(-1)));
};

try {
  await viewport(375, 812);
  await send('Network.setCacheDisabled',{cacheDisabled:true});
  await navigate('/');
  await delay(750);
  const resources=await evaluate(`performance.getEntriesByType('resource').filter(r=>r.initiatorType==='script').map(r=>({name:r.name.split('/').at(-1),transfer:r.transferSize,decoded:r.decodedBodySize}))`);
  check('Cold homepage script inventory',true,{scripts:resources.length,transferredBytes:resources.reduce((n,r)=>n+r.transfer,0),decodedBytes:resources.reduce((n,r)=>n+r.decoded,0),largest:resources.sort((a,b)=>b.decoded-a.decoded).slice(0,3)});
  await send('Network.setCacheDisabled',{cacheDisabled:false});
  await click('button[aria-controls="mobile-menu"]');
  const geometry = await evaluate(`(() => { const menu=document.querySelector('#mobile-menu'); const header=document.querySelector('[data-site-navigation]'); return { menu:menu?.getBoundingClientRect().toJSON(), header:header?.getBoundingClientRect().toJSON(), backdrop:header ? getComputedStyle(header).backdropFilter : null, overflow:document.body.style.overflow, focus:document.activeElement?.textContent, htmlClass:document.documentElement.className }; })()`);
  check('Mobile menu fills viewport below header', geometry.menu?.height >= 750, geometry);
  await screenshot(process.argv.includes('--baseline') ? 'baseline-mobile-menu' : 'mobile-menu');
  if (process.argv.includes('--baseline')) {
    await key('Escape');
  } else {
    await key('Escape');
    check('Escape closes and restores focus', await evaluate(`!document.querySelector('#mobile-menu') && document.activeElement?.getAttribute('aria-controls') === 'mobile-menu' && document.body.style.overflow !== 'hidden'`));
    await click('button[aria-controls="mobile-menu"]');
    await click('button[aria-controls="mobile-menu"]');
    check('Menu button closes panel', await evaluate(`!document.querySelector('#mobile-menu')`));
    await click('button[aria-controls="mobile-menu"]');
    await evaluate(`document.querySelector('#mobile-menu a[href^="mailto:"]').focus()`);
    await key('Tab');
    check('Tab wraps from last link to first control', await evaluate(`document.activeElement?.matches('header a[href="/"]')`));
    await key('Tab',8);
    check('Shift+Tab wraps to last menu link', await evaluate(`document.activeElement?.getAttribute('href')?.startsWith('mailto:')`));
    const scrollBefore = await evaluate('scrollY');
    await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:200,y:300,deltaY:350,deltaX:0});
    await delay(100);
    check('Background does not scroll while menu open',(await evaluate('scrollY'))===scrollBefore);
    await key('Tab', 8);
    check('Shift+Tab stays within navigation header', await evaluate(`!!document.activeElement?.closest('[data-site-navigation]')`));
    await key('Tab');
    check('Tab stays within navigation header', await evaluate(`!!document.activeElement?.closest('[data-site-navigation]')`));
    await click('header button[aria-label="Dark theme"]');
    check('Theme works while menu open', await evaluate(`document.documentElement.classList.contains('dark') && !!document.querySelector('#mobile-menu')`));
    await evaluate(`window.__auditNavigationToken = 'client-navigation'`);
    await click('#mobile-menu a[href="/about"]');
    await until(`location.pathname === '/about' && !document.querySelector('#mobile-menu')`);
    check('Navigation closes menu and unlocks scroll', await evaluate(`document.body.style.overflow !== 'hidden'`));
    check('Link navigation preserves document',await evaluate(`window.__auditNavigationToken === 'client-navigation'`));
    await evaluate(`history.back()`);
    await until(`location.pathname === '/'`);
    check('Back navigation keeps menu closed',await evaluate(`!document.querySelector('#mobile-menu') && document.body.style.overflow !== 'hidden'`));
    await evaluate(`history.forward()`);
    await until(`location.pathname === '/about'`);
    await click('button[aria-controls="mobile-menu"]');
    check('Active route in menu', await evaluate(`document.querySelector('#mobile-menu a[href="/about"]')?.getAttribute('aria-current') === 'page'`));
    await viewport(1366, 768);
    await delay(200);
    check('Resize to desktop closes and unlocks menu', await evaluate(`!document.querySelector('#mobile-menu') && document.body.style.overflow !== 'hidden'`));
    await click('header nav[aria-label="Primary"] a[href="/work"]');
    await until(`location.pathname === '/work'`);
    check('Desktop navigation works', await evaluate(`getComputedStyle(document.querySelector('header nav[aria-label="Primary"]')).display !== 'none'`));
    await click('header nav[aria-label="Primary"] button[aria-label="Light theme"]');
    await send('Page.reload');
    await until(`document.readyState === 'complete'`);
    check('Theme persists on refresh', await evaluate(`document.documentElement.classList.contains('light') && localStorage.getItem('theme') === 'light'`));
    const projectPath = await evaluate(`document.querySelector('main a[href^="/work/"]')?.getAttribute('href')`);
    const projectPaths = await evaluate(`[...new Set([...document.querySelectorAll('main a[href^="/work/"]')].map(a=>a.getAttribute('href')))]`);
    await navigate('/writing');
    const articlePath = await evaluate(`document.querySelector('main a[href^="/writing/"]')?.getAttribute('href')`);
    const paths = ['/', '/work', '/about', '/writing', '/contact', '/auth', ...(projectPath ? [projectPath] : []), ...(articlePath ? [articlePath] : [])];
    const sizes = [[320,568],[375,812],[390,844],[430,932],[768,1024],[1024,768],[1366,768],[1920,1080]];
    for (const path of paths) {
      await navigate(path);
      for (const [width,height] of sizes) {
        await viewport(width,height);
        await delay(80);
        const info = await evaluate(`({ width:innerWidth, scroll:document.documentElement.scrollWidth, h1:document.querySelector('h1')?.textContent, brokenImages:[...document.images].filter(i=>i.complete&&!i.naturalWidth).map(i=>i.getAttribute('src')), main:document.querySelectorAll('main:not([hidden])').length })`);
        check(`${path} at ${width}x${height}`, info.scroll <= width && info.brokenImages.length === 0 && !info.h1?.includes('Application error'), info);
        if (width === 320 || width === 1366) await screenshot(`${path.replaceAll('/','_') || 'home'}-${width}`);
      }
    }
    for (const path of projectPaths.filter(path=>path!==projectPath)) {
      await navigate(path);
      for (const [width,height] of sizes) {
        await viewport(width,height);
        await delay(80);
        check(`${path} renders at ${width}x${height}`,await evaluate(`document.documentElement.scrollWidth <= innerWidth && !document.querySelector('h1')?.textContent.includes('unavailable')`));
      }
    }
    for (const [width,height] of sizes.filter(([width])=>width<1024)) {
      await viewport(width,height);
      await navigate('/');
      await click('button[aria-controls="mobile-menu"]');
      await until('!!document.querySelector("#mobile-menu")');
      check(`Menu geometry and hit targets at ${width}`,await evaluate(`(() => {const m=document.querySelector('#mobile-menu');if(!m)return false;const r=m.getBoundingClientRect();return r.height>=innerHeight-57 && [...m.querySelectorAll('a')].every(a=>{a.scrollIntoView({block:'nearest',behavior:'instant'});const b=a.getBoundingClientRect();const hit=document.elementFromPoint(b.x+b.width/2,Math.min(innerHeight-1,b.y+b.height/2));return hit===a||a.contains(hit)})})()`));
      await key('Escape');
    }
    for (const theme of ['Light','Dark','System']) {
      await click(`header button[aria-label="${theme} theme"]`);
      check(`${theme} theme can be selected`,await evaluate(`localStorage.getItem('theme') === '${theme.toLowerCase()}'`));
    }
    for (const path of ['/work','/about','/writing','/contact','/']) {
      await click('button[aria-controls="mobile-menu"]');
      await click(`#mobile-menu a[href="${path}"]`);
      await until(`location.pathname === '${path}' && !document.querySelector('#mobile-menu')`);
      check(`Mobile link ${path} works and closes menu`,true);
    }
    if (projectPath) {
      await viewport(390,844);
      await navigate(projectPath);
      await click('button[aria-controls="mobile-menu"]');
      check('Nested project active state', await evaluate(`document.querySelector('#mobile-menu a[href="/work"]')?.getAttribute('aria-current') === 'page'`));
      await key('Escape');
    }
    for (const path of ['/work/nonexistent-audit-slug','/writing/nonexistent-audit-slug','/nonexistent-audit-route']) {
      const response = await fetch(base+path);
      check(`${path} HTTP 404`, response.status === 404, { status:response.status });
    }
    for (const path of ['/admin','/admin/projects','/admin/posts','/admin/messages','/admin/settings']) {
      await navigate(path);
      await until(`location.pathname === '/auth' || document.body.innerText.includes('unavailable')`);
      check(`${path} denies anonymous access`, await evaluate(`location.pathname === '/auth'`));
    }
    await navigate('/contact');
    await until(`!document.querySelector('button[type="submit"]').disabled`);
    await click('button[type="submit"]');
    check('Contact required validation', await evaluate(`!!document.querySelector('[aria-invalid="true"],input:invalid')`));
    check('Contact focuses first invalid field',await evaluate(`document.activeElement?.id === 'name'`));
    const accessibility = await send('Accessibility.getFullAXTree');
    check('Contact controls have accessible names',accessibility.nodes.filter(n=>!n.ignored&&['textbox','button'].includes(n.role?.value)).every(n=>n.name?.value?.trim()));
    for (const path of ['/', '/work','/about','/writing','/contact']) {
      const response=await fetch(base+path);
      const html=await response.text();
      check(`${path} security headers`,response.headers.get('x-content-type-options')==='nosniff'&&response.headers.get('x-frame-options')==='DENY');
      check(`${path} canonical and metadata`,html.includes(`https://www.mcwachira.com${path==='/'?'/':path}`)&&html.includes('property="og:title"')&&html.includes('name="description"'));
    }
    const robots=await fetch(base+'/robots.txt').then(r=>r.text());
    check('robots references sitemap and blocks admin',robots.includes('Disallow: /admin')&&robots.includes('Sitemap: https://www.mcwachira.com/sitemap.xml'));
    const sitemap=await fetch(base+'/sitemap.xml').then(r=>r.text());
    const indexableProjectPaths=[];
    for(const path of projectPaths) {
      const response=await fetch(base+path);
      const html=await response.text();
      const robotsDirective=html.match(/<meta\s+name="robots"\s+content="([^"]+)"/i)?.[1]||'';
      if(response.status===200&&!/noindex/i.test(robotsDirective)) indexableProjectPaths.push(path);
    }
    const missingProjectPaths=indexableProjectPaths.filter(path=>!sitemap.includes(path));
    check('Sitemap contains public indexable project routes only',!sitemap.includes('/admin')&&!sitemap.includes('/auth')&&missingProjectPaths.length===0,{indexableProjectPaths,missingProjectPaths});
    const imageResponse=await fetch(base+'/opengraph-image');
    check('Social image is a PNG',imageResponse.status===200&&imageResponse.headers.get('content-type')?.includes('image/png'));
    if(imageResponse.ok) await writeFile('.audit/screenshots/social-image.png',Buffer.from(await imageResponse.arrayBuffer()));
  }
} finally {
  await writeFile('.audit/browser-results.json', JSON.stringify({ results, events }, null, 2));
  socket.close();
}
if (results.some(r => !r.pass)) process.exitCode = 1;
