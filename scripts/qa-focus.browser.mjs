// Real-keyboard regression for Q&A focus contrast. No enquiry or Q&A submission.
// Requires a running local app and a separate Chromium/Edge CDP browser.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

const base = process.env.AUDIT_BASE_URL || 'http://localhost:3101';
const cdp = process.env.AUDIT_CDP_URL || 'http://127.0.0.1:9222';
const baseline = process.argv.includes('--baseline');
const output = '.audit/remediation/focus';
const targetResponse = await fetch(`${cdp}/json/new?about:blank`, { method: 'PUT' });
assert.ok(targetResponse.ok, 'CDP browser must be available');
const target = await targetResponse.json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});

let sequence = 0;
const pending = new Map();
const diagnostics = [];
ws.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data);
  if (message.id) {
    const entry = pending.get(message.id);
    pending.delete(message.id);
    if (!entry) return;
    if (message.error) entry.reject(new Error(message.error.message));
    else entry.resolve(message.result);
  } else if (message.method === 'Runtime.exceptionThrown' || message.method === 'Network.loadingFailed') {
    diagnostics.push({ type: message.method, description: message.params.exceptionDetails?.text || message.params.errorText });
  }
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++sequence;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async expression => {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
};
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const until = async expression => {
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    if (await evaluate(expression)) return;
    await delay(100);
  }
  throw new Error(`Timed out waiting for ${expression}`);
};
const tab = async () => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  await delay(100);
};

await mkdir(output, { recursive: true });
const results = [];
let originalTheme;
let failure;
try {
  await Promise.all([send('Page.enable'), send('Runtime.enable'), send('Network.enable')]);
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `${base}/contact` });
  await until('document.readyState === "complete" && !!document.querySelector("#qa-question")');
  await evaluate('document.fonts.ready');
  await delay(500);
  originalTheme = await evaluate('localStorage.getItem("theme")');
  for (const theme of ['light', 'dark']) {
    await evaluate(`(() => {
      const button = [...document.querySelectorAll('button[aria-label="${theme === 'light' ? 'Light' : 'Dark'} theme"]')].find(element => element.getClientRects().length);
      if (!button) throw new Error('Theme control unavailable');
      document.querySelector('#qa-question').blur();
      button.click();
    })()`);
    await until(`document.documentElement.classList.contains('${theme}')`);
    await delay(100);
    const hoverPoint = await evaluate(`(() => {
      const field = document.querySelector('#qa-question');
      field.scrollIntoView({ block: 'center', behavior: 'instant' });
      const box = field.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...hoverPoint });
    const hovered = await evaluate(`(() => {
      const field = document.querySelector('#qa-question'), style = getComputedStyle(field);
      return { focused: document.activeElement === field, outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth };
    })()`);
    // Place the keyboard start immediately before the field, then use actual Tab.
    // No suggestion button is activated; that would call the external provider.
    await evaluate(`(() => {
      const field = document.querySelector('#qa-question');
      const precedingButtons = field.closest('form').previousElementSibling.querySelectorAll('button');
      precedingButtons[precedingButtons.length - 1].focus();
    })()`);
    await tab();
    const measured = await evaluate(`(() => {
      const field = document.querySelector('#qa-question');
      const style = getComputedStyle(field);
      const exterior = getComputedStyle(field.closest('form').parentElement).backgroundColor;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      const rgb = value => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = exterior;
        context.fillRect(0, 0, 1, 1);
        context.fillStyle = value;
        context.fillRect(0, 0, 1, 1);
        return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const luminance = values => values.map(value => {
        value /= 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      }).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
      const contrast = (first, second) => {
        const a = luminance(first), b = luminance(second);
        return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
      };
      const border = rgb(style.borderTopColor), outline = rgb(style.outlineColor);
      const interior = rgb(style.backgroundColor), outside = rgb(exterior);
      const hasOutline = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2;
      // Record the original border failure too; the fixed requirement is a visible
      // two-pixel outline with >=3:1 contrast against both adjacent surfaces.
      return {
        theme: '${theme}', focused: document.activeElement === field,
        focusVisible: field.matches(':focus-visible'), outlineStyle: style.outlineStyle,
        outlineWidth: style.outlineWidth, outlineOffset: style.outlineOffset,
        boxShadow: style.boxShadow, outlineRgb: outline, borderRgb: border,
        interiorRgb: interior, exteriorRgb: outside,
        borderContrast: contrast(border, outside), borderPass: contrast(border, outside) >= 3,
        outlineInteriorContrast: contrast(outline, interior),
        outlineExteriorContrast: contrast(outline, outside),
        pass: document.activeElement === field && field.matches(':focus-visible') && hasOutline
          && contrast(outline, interior) >= 3 && contrast(outline, outside) >= 3,
      };
    })()`);
    measured.hovered = hovered;
    measured.keyboardFocusDistinctFromHover = !hovered.focused && measured.outlineStyle !== 'none'
      && (measured.outlineStyle !== hovered.outlineStyle || measured.outlineWidth !== hovered.outlineWidth);
    measured.pass = measured.pass && measured.keyboardFocusDistinctFromHover;
    results.push(measured);
    const screenshot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await writeFile(`${output}/${baseline ? 'baseline-' : ''}qa-focus-${theme}.png`, Buffer.from(screenshot.data, 'base64'));
  }
  assert.equal(diagnostics.length, 0, 'No browser runtime or request failures are expected');
  if (baseline) {
    assert.ok(results[0].focused && results[0].focusVisible, 'Baseline uses real keyboard focus');
    assert.ok(results[0].borderContrast < 3 && results[0].outlineStyle === 'none', 'Baseline must reproduce inadequate light-theme focus');
  } else {
    for (const result of results) assert.ok(result.pass, `${result.theme} keyboard outline must meet 3:1 on both adjacent surfaces`);
  }
} catch (error) {
  failure = error.message;
} finally {
  if (originalTheme !== undefined) {
    await evaluate(`(() => {
      const value = ${JSON.stringify(originalTheme)};
      const label = value === 'light' ? 'Light' : value === 'dark' ? 'Dark' : 'System';
      const button = [...document.querySelectorAll('button[aria-label="' + label + ' theme"]')].find(element => element.getClientRects().length);
      button?.click();
      if (value === null) localStorage.removeItem('theme');
    })()`).catch(() => {});
  }
  const report = { mode: baseline ? 'baseline reproduction' : 'regression', base, viewport: [1366, 768], results, diagnostics, realProviderCalls: 0, failure };
  await writeFile(`${output}/${baseline ? 'baseline-' : ''}browser-results.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await send('Page.close').catch(() => {});
  ws.close();
}
if (failure) process.exitCode = 1;
