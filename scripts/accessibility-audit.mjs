import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
const base = process.env.AUDIT_BASE_URL || 'http://localhost:3100';
const target = await fetch('http://127.0.0.1:9222/json/new?about:blank',{method:'PUT'}).then(r=>r.json());
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(resolve=>ws.addEventListener('open',resolve,{once:true}));
let id=0;
const pending=new Map();
ws.addEventListener('message',({data})=>{const m=JSON.parse(data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);if(m.error)p.reject(new Error(JSON.stringify(m.error)));else p.resolve(m.result);}});
const send=(method,params={})=>new Promise((resolve,reject)=>{pending.set(++id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const until=async expression=>{for(let i=0;i<450;i++){if(await evaluate(expression))return;await delay(100);}throw new Error('Timed out: '+expression);};
const navigate=async path=>{await send('Page.navigate',{url:base+path});await until('document.readyState === "complete" && !!document.querySelector("h1")');await delay(250);};
await Promise.all([send('Page.enable'),send('Runtime.enable')]);
const folder=(await readdir('node_modules/.pnpm')).find(n=>n.startsWith('axe-core@'));
if(!folder)throw new Error('The existing axe-core dependency is unavailable.');
const axe=await readFile(`node_modules/.pnpm/${folder}/node_modules/axe-core/axe.min.js`,'utf8');
await mkdir('.audit',{recursive:true});
const results=[];
async function scan(label){
  await evaluate(axe);
  const result=await evaluate(`axe.run(document, {runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa','best-practice']}}).then(r=>({violations:r.violations.map(v=>({id:v.id,impact:v.impact,description:v.description,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:r.incomplete.map(v=>({id:v.id,count:v.nodes.length})),passes:r.passes.length}))`);
  results.push({label,...result});
  console.log(JSON.stringify(results.at(-1)));
}
try {
  for(const [width,height] of [[320,568],[1366,768]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<768});
    for(const path of ['/','/work','/about','/writing','/contact','/auth','/work/wavemark-properties','/work/kijani-atelier','/work/zoho-armco-middleware','/work/zoho-armco-gateway','/work/zoho-armco-dashboard']) {
      await navigate(path);
      // Wait for the hydrated theme control before clicking it. The server HTML
      // includes the buttons before their React handlers are attached; a click
      // in that window can leave the previous theme active while the scenario
      // is incorrectly labelled as the requested theme.
      if (path !== '/auth') {
        await until(`document.querySelectorAll('button[aria-pressed="true"][aria-label$="theme"]').length >= 1`);
      }
      for(const theme of ['light','dark']) {
        if(path==='/auth') {
          await evaluate(`localStorage.setItem('theme','${theme}')`);
          await navigate(path);
          await until(`document.documentElement.classList.contains('${theme}')`);
        } else {
          await until(`!!document.querySelector('button[aria-label="${theme==='light'?'Light':'Dark'} theme"]')`);
          await evaluate(`document.querySelector('button[aria-label="${theme==='light'?'Light':'Dark'} theme"]').click()`);
          await until(`document.documentElement.classList.contains('${theme}') && document.querySelector('button[aria-label="${theme==='light'?'Light':'Dark'} theme"]')?.getAttribute('aria-pressed') === 'true'`);
        }
        await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))))');
        await delay(250);
        await scan(`${path} ${width} ${theme}`);
      }
      if(width===320&&path==='/') {
        await evaluate(`document.querySelector('button[aria-controls="mobile-menu"]').click()`);
        await delay(150);
        await scan('Open mobile menu 320 dark');
        await evaluate(`document.querySelector('button[aria-controls="mobile-menu"]').click()`);
      }
    }
  }
} finally {
  await writeFile('.audit/accessibility-results.json',JSON.stringify(results,null,2));
  ws.close();
}
if(results.some(r=>r.violations.length))process.exitCode=1;
