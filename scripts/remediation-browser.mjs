// Actual-browser regression. Requires an existing Chromium CDP browser and local app.
// Never sends contact, authentication, admin mutation or model requests.
import { mkdir, writeFile } from 'node:fs/promises';

const base = process.env.AUDIT_BASE_URL || 'http://localhost:3101';
const debug = process.env.AUDIT_CDP_URL || 'http://127.0.0.1:9222';
const phase = process.argv.includes('--baseline') ? 'baseline' : 'final';
const output = `.audit/remediation/browser-${phase}`;
await mkdir(output, { recursive: true });
const target = await fetch(`${debug}/json/new?about:blank`, { method: 'PUT' }).then(r => r.json());
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
let sequence = 0;
const pending = new Map();
const diagnostics = [];
socket.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data);
  if (message.id) {
    const entry = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) entry.reject(new Error(message.error.message)); else entry.resolve(message.result);
  } else if (message.method === 'Runtime.exceptionThrown') {
    diagnostics.push({ type: 'exception', text: message.params.exceptionDetails?.text });
  } else if (message.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(message.params.type)) {
    diagnostics.push({ type: message.params.type, text: message.params.args.map(a => a.value || a.description).join(' ') });
  } else if (message.method === 'Network.loadingFailed' && !message.params.canceled) {
    diagnostics.push({ type: 'network', error: message.params.errorText });
  }
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++sequence;
  pending.set(id, { resolve, reject });
  socket.send(JSON.stringify({ id, method, params }));
});
const evaluate = async expression => {
  const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
  return response.result.value;
};
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const until = async expression => {
  const end = Date.now() + 30000;
  while (Date.now() < end) { if (await evaluate(expression)) return; await delay(80); }
  throw new Error(`Browser condition timed out: ${expression}`);
};
const viewport = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
const navigate = async path => {
  await send('Page.navigate', { url: base + path });
  await until('document.readyState === "complete" && !!document.querySelector("h1")');
  await evaluate('document.fonts.ready.then(() => true)');
  await delay(180);
};
const click = async selector => {
  const point = await evaluate(`(() => {const e=[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.getClientRects().length);if(!e)throw new Error('Missing visible control');e.scrollIntoView({block:'center',behavior:'instant'});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
  await delay(100);
};
const key = async (key, modifiers = 0) => {
  const code = key === 'Tab' ? 9 : key === 'Escape' ? 27 : undefined;
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, modifiers, windowsVirtualKeyCode: code });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, modifiers });
  await delay(80);
};
const screenshot = async (name, full = false) => {
  const image = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full });
  await writeFile(`${output}/${name}.png`, Buffer.from(image.data, 'base64'));
};
const results = [];
const check = (name, pass, evidence) => { results.push({ name, pass, evidence }); console.log(JSON.stringify(results.at(-1))); };
const sizes = [[320,568],[375,812],[390,844],[430,932],[768,1024],[1024,768],[1366,768],[1920,1080]];

// Range rects contain font line metrics, not glyph ink. Compute the ink edges
// from each actual text character's browser range and loaded canvas font metrics.
function measureHero() {
  const heading = document.querySelector('main h1');
  const [first, previous, emphasized, next] = heading.children;
  const highlight = emphasized.firstElementChild;
  const rect = element => { const r=element.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,height:r.height,width:r.width}; };
  function ink(element) {
    const context = document.createElement('canvas').getContext('2d');
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let top=Infinity, bottom=-Infinity;
    for (let node=walker.nextNode();node;node=walker.nextNode()) {
      const style = getComputedStyle(node.parentElement);
      context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      for (let index=0;index<node.textContent.length;index++) {
        const char = node.textContent[index]; if (/\s/.test(char)) continue;
        const range=document.createRange();range.setStart(node,index);range.setEnd(node,index+1);
        const r=range.getBoundingClientRect(),m=context.measureText(char);
        const baseline=r.top+(r.height-m.fontBoundingBoxAscent-m.fontBoundingBoxDescent)/2+m.fontBoundingBoxAscent;
        top=Math.min(top,baseline-m.actualBoundingBoxAscent);bottom=Math.max(bottom,baseline+m.actualBoundingBoxDescent);
      }
    }
    return {top,bottom};
  }
  const before=ink(previous),after=ink(next),marked=rect(highlight),bounds=rect(heading);
  return {
    width:innerWidth,height:innerHeight,fontSize:getComputedStyle(heading).fontSize,
    lineHeight:getComputedStyle(heading).lineHeight,highlightDisplay:getComputedStyle(highlight).display,
    heading:bounds,firstInk:ink(first),previousInk:before,highlight:marked,nextInk:after,
    beforeGap:marked.top-before.bottom,afterGap:after.top-marked.bottom,
    noHorizontalOverflow:document.documentElement.scrollWidth<=innerWidth,
    insideHeading:marked.left>=bounds.left-.5&&marked.right<=bounds.right+.5&&marked.top>=bounds.top-.5&&marked.bottom<=bounds.bottom+.5,
  };
}

await Promise.all([send('Page.enable'), send('Runtime.enable'), send('Network.enable')]);
try {
  await navigate('/');
  for (const [width,height] of sizes) {
    await viewport(width,height);
    for (const theme of ['light','dark']) {
      await click(`header button[aria-label="${theme === 'light' ? 'Light' : 'Dark'} theme"]`);
      await until(`document.documentElement.classList.contains('${theme}')`);
      await evaluate('window.scrollTo({top:0,behavior:"instant"})');
      await delay(160);
      const geometry = await evaluate(`(${measureHero.toString()})()`);
      check(`Hero ${width}x${height} ${theme} no clipping/overflow`,geometry.beforeGap>=-.5&&geometry.afterGap>=-.5&&geometry.noHorizontalOverflow&&geometry.insideHeading,geometry);
      await screenshot(`hero-${width}-${theme}`,true);
    }
  }
  if (phase !== 'baseline') {
    // Use actual pointer and keyboard input on the unchanged navigation.
    await viewport(375,812);await navigate('/');
    await click('button[aria-controls="mobile-menu"]');
    check('Mobile menu opens and focuses Home',await evaluate(`!!document.querySelector('#mobile-menu') && document.activeElement?.closest('#mobile-menu') && document.body.style.overflow==='hidden'`));
    await evaluate(`document.querySelector('#mobile-menu a[href^="mailto:"]').focus()`);await key('Tab');
    check('Menu Tab wraps to first control',await evaluate(`document.activeElement?.matches('header a[href="/"]')`));
    await key('Tab',8);
    check('Menu Shift+Tab wraps to last link',await evaluate(`document.activeElement?.getAttribute('href')?.startsWith('mailto:')`));
    const before=await evaluate('scrollY');
    await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:180,y:240,deltaY:350,deltaX:0});await delay(100);
    check('Menu wheel locks background',await evaluate('scrollY')===before);
    await key('Escape');
    check('Escape closes/restores focus/scroll',await evaluate(`!document.querySelector('#mobile-menu')&&document.body.style.overflow!=='hidden'&&document.activeElement?.getAttribute('aria-controls')==='mobile-menu'`));
    await evaluate(`window.__remediationDocument='same-document'`);
    for (const path of ['/work','/about','/writing','/contact','/']) {
      await click('button[aria-controls="mobile-menu"]');await click(`#mobile-menu a[href="${path}"]`);
      await until(`location.pathname==='${path}'&&!document.querySelector('#mobile-menu')`);
      check(`Mobile ${path} route and document preserved`,await evaluate(`window.__remediationDocument==='same-document'&&document.body.style.overflow!=='hidden'`));
    }
    await click('button[aria-controls="mobile-menu"]');await viewport(1366,768);await delay(180);
    check('Desktop resize removes overlay/unlocks',await evaluate(`!document.querySelector('#mobile-menu')&&document.body.style.overflow!=='hidden'`));
    await click('header nav[aria-label="Primary"] a[href="/work"]');await until(`location.pathname==='/work'`);
    check('Desktop work link/active route',await evaluate(`document.querySelector('header nav a[href="/work"]')?.getAttribute('aria-current')==='page'`));
    await click('header button[aria-label="Dark theme"]');await send('Page.reload');
    await until('document.readyState==="complete"&&!!document.querySelector("h1")');
    check('Theme persists refresh',await evaluate(`document.documentElement.classList.contains('dark')&&localStorage.getItem('theme')==='dark'`));
    const projectPaths=await evaluate(`[...new Set([...document.querySelectorAll('main a[href^="/work/"]')].map(e=>e.getAttribute('href')))]`);
    for (const path of ['/','/work','/about','/writing','/contact',...projectPaths]) {
      const response=await fetch(base+path);await navigate(path);
      for (const [width,height] of sizes) {
        await viewport(width,height);await delay(50);
        const page=await evaluate(`({h1:document.querySelector('h1')?.textContent,width:innerWidth,scroll:document.documentElement.scrollWidth,broken:[...document.images].filter(e=>e.complete&&!e.naturalWidth).length,error:!!document.querySelector('main')&&/temporarily unavailable|That page is not here/.test(document.querySelector('main').innerText)})`);
        check(`${path} ${width}x${height} renders`,response.status===200&&page.scroll<=page.width&&!page.broken&&!page.error,page);
      }
    }
    for (const path of ['/work/nonexistent-remediation','/writing/nonexistent-remediation','/nonexistent-remediation']) {
      const response=await fetch(base+path);check(`${path} status404`,response.status===404,{status:response.status});
    }
    await navigate('/contact');await until(`!!document.querySelector('form button[type="submit"]:not([disabled])')`);
    await click('form button[type="submit"]');
    check('Contact invalid validation/focus retained',await evaluate(`document.activeElement?.id==='name'&&document.querySelector('#name').getAttribute('aria-invalid')==='true'`));
  }
} finally {
  await writeFile(`${output}/results.json`,JSON.stringify({phase,base,results,diagnostics},null,2));
  await send('Page.close').catch(()=>{});socket.close();
}
if(results.some(r=>!r.pass)||diagnostics.length)process.exitCode=1;
