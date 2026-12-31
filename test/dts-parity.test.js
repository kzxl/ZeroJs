import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function dtsDeclaresExport(dts, name) {
  const esc = escapeRegExp(name);
  // Direct declaration: export (declare )?(async )?(function|class|const|let|var) <name>
  const declRe = new RegExp(`^\\s*export\\s+(?:declare\\s+)?(?:async\\s+)?(?:function|class|const|let|var)\\s+${esc}\\b`, 'm');
  if (declRe.test(dts)) return true;
  // Namespace re-export: export * as <name> from ...
  const nsRe = new RegExp(`^\\s*export\\s+\\*\\s+as\\s+${esc}\\b`, 'm');
  if (nsRe.test(dts)) return true;
  // Named export list: export { ..., <name>, ... }
  const blockRe = /export\s*\{([^}]+)\}/g;
  for (const match of dts.matchAll(blockRe)) {
    const items = match[1].split(',').map((s) => s.trim().replace(/^type\s+/, ''));
    for (const item of items) {
      if (!item) continue;
      const parts = item.split(/\s+as\s+/);
      const exported = parts[parts.length - 1].trim();
      if (exported === name) return true;
    }
  }
  return false;
}

function resolveDtsExports(dtsPath, visited = new Set()) {
  const norm = path.resolve(dtsPath);
  if (visited.has(norm) || !fs.existsSync(norm)) return '';
  visited.add(norm);
  const src = fs.readFileSync(norm, 'utf8');
  let combined = src;
  const starRe = /^\s*export\s+\*\s+from\s+['"]([^'"]+)['"]/gm;
  for (const match of src.matchAll(starRe)) {
    const target = match[1].replace(/\.js$/, '.d.ts');
    const resolved = path.resolve(path.dirname(norm), target);
    combined += `\n${resolveDtsExports(resolved, visited)}`;
  }
  return combined;
}

test('every package.json export subpath has matching .d.ts declarations for all runtime exports', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const missing = [];

  for (const [subpath, target] of Object.entries(pkg.exports)) {
    const jsPath = path.join(ROOT, target.default);
    const dtsPath = path.join(ROOT, target.types);
    assert.ok(fs.existsSync(dtsPath), `missing .d.ts for ${subpath}`);
    const mod = await import(pathToFileURL(jsPath).href);
    const dts = resolveDtsExports(dtsPath);
    for (const name of Object.keys(mod)) {
      if (name === 'default') continue;
      if (!dtsDeclaresExport(dts, name)) {
        missing.push(`${subpath}: ${name}`);
      }
    }
  }

  assert.deepEqual(missing, [], `Runtime exports missing from .d.ts:\n${missing.join('\n')}`);
});
