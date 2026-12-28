import { mkdir, writeFile } from 'node:fs/promises';

const base = process.env.AUDIT_BASE_URL || 'http://127.0.0.1:3101';
const browser = process.env.AUDIT_CDP_URL || 'http://127.0.0.1:9222';
const target = await fetch(`${browser}/json/new?about:blank`, { method: 'PUT' }).then(response => response.json());
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
let sequence = 0;
const pending = new Map();
socket.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data);
  if (!message.id) return;
  const entry = pending.get(message.id);
  if (!entry) return;
  pending.delete(message.id);
  if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
  else entry.resolve(message.result);
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++sequence;
  pending.set(id, { resolve, reject });
  socket.send(JSON.stringify({ id, method, params }));
});
const evaluate = async expression => {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

try {
  await Promise.all([send('Page.enable'), send('Runtime.enable')]);
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    window.__seoVitals = { lcp: 0, cls: 0 };
    try { new PerformanceObserver(list => { for (const item of list.getEntries()) window.__seoVitals.lcp = item.startTime; }).observe({type:'largest-contentful-paint', buffered:true}); } catch {}
    try { new PerformanceObserver(list => { for (const item of list.getEntries()) if (!item.hadRecentInput) window.__seoVitals.cls += item.value; }).observe({type:'layout-shift', buffered:true}); } catch {}
  })();` });
  const routes = ['/', '/about', '/work', '/writing', '/contact', '/writing/a-deep-dive-into-event-emitters-in-nodejs'];
  const results = [];
  for (const route of routes) {
    const samples = [];
    for (let run = 0; run < 3; run += 1) {
      await send('Page.navigate', { url: `${base}${route}` });
      for (let attempt = 0; attempt < 300; attempt += 1) {
        if (await evaluate(`document.readyState === 'complete' && !!document.querySelector('h1')`)) break;
        await sleep(100);
      }
      await sleep(2500);
      samples.push(await evaluate(`(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        const resources = performance.getEntriesByType('resource');
        const scripts = resources.filter(item => item.initiatorType === 'script' || /\\.js(?:\\?|$)/.test(item.name));
        return {
          ttfbMs: nav ? Math.round(nav.responseStart - nav.requestStart) : null,
          lcpMs: window.__seoVitals?.lcp ? Math.round(window.__seoVitals.lcp) : null,
          cls: Number((window.__seoVitals?.cls ?? 0).toFixed(4)),
          scriptCount: scripts.length,
          scriptTransferBytes: scripts.reduce((total, item) => total + item.transferSize, 0),
          scriptDecodedBytes: scripts.reduce((total, item) => total + item.decodedBodySize, 0),
        };
      })()`));
    }
    const median = key => [...samples.map(sample => sample[key]).filter(Number.isFinite)].sort((a, b) => a - b)[Math.floor(samples.length / 2)] ?? null;
    results.push({ route, samples, median: Object.fromEntries(['ttfbMs', 'lcpMs', 'cls', 'scriptCount', 'scriptTransferBytes', 'scriptDecodedBytes'].map(key => [key, median(key)])) });
  }
  const report = { measuredAt: new Date().toISOString(), base, viewport: '1366x768', throttling: 'none (local production build)', results, inp: 'Not measured: synthetic navigation does not represent field INP.' };
  await mkdir('reports', { recursive: true });
  await writeFile('reports/seo-performance-lab.json', `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} finally {
  socket.close();
}
