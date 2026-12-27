// Execute actual application modules with explicit service/framework doubles.
// Tests never load local environment files or call production services by default.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import Module, { createRequire } from 'node:module';
import ts from 'typescript';

const nativeRequire = createRequire(import.meta.url);

export function loader(overrides = {}) {
  const cache = new Map();
  function load(filename) {
    filename = path.resolve(filename);
    if (cache.has(filename)) return cache.get(filename).exports;
    const mod = new Module(filename);
    cache.set(filename, mod);
    mod.filename = filename;
    mod.paths = Module._nodeModulePaths(path.dirname(filename));
    mod.require = id => {
      if (Object.hasOwn(overrides, id)) return overrides[id];
      if (id === 'server-only') return {};
      if (id === 'next/cache') return { cacheLife() {}, cacheTag() {}, updateTag() {}, revalidatePath() {}, async io() {} };
      if (id.startsWith('.') || id.startsWith('@/')) {
        const target = id.startsWith('@/') ? path.resolve('src', id.slice(2)) : path.resolve(path.dirname(filename), id);
        for (const suffix of ['.ts', '.tsx', '/index.ts']) {
          try { readFileSync(target + suffix); return load(target + suffix); } catch (error) { if (error.code !== 'ENOENT') throw error; }
        }
      }
      return nativeRequire(id);
    };
    const code = ts.transpileModule(readFileSync(filename, 'utf8'), { compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    } }).outputText;
    mod._compile(code, filename);
    return mod.exports;
  }
  return load;
}
