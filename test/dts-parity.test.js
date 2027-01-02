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
  const declRe = new RegExp(`^\\s*export\\s+(?:declare\\s+)?(?:async\\s+)?(?:function|class|const|let|var)\\s+${esc}\\b`, 'm');
  if (declRe.test(dts)) return true;
  const nsRe = new RegExp(`^\\s*export\\s+\\*\\s+as\\s+${esc}\\b`, 'm');
  if (nsRe.test(dts)) return true;
  const blockRe = /export\s*\{([^}]+)\}/g;
  for (const match of dts.matchAll(blockRe)) {
    const items = match[1].split(',').map((s) => s.trim());
    for (const item of items) {
      if (!item || /^type\s+/.test(item)) continue;
      const parts = item.split(/\s+as\s+/);
      const exported = parts[parts.length - 1].trim();
      if (exported === name) return true;
    }
  }
  return false;
}

function collectDtsValueExports(dts) {
  const names = new Set();
  const declRe = /^\s*export\s+(?:declare\s+)?(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_$][\w$]*)\b/gm;
  for (const m of dts.matchAll(declRe)) names.add(m[1]);
  const nsRe = /^\s*export\s+\*\s+as\s+([A-Za-z_$][\w$]*)\b/gm;
  for (const m of dts.matchAll(nsRe)) names.add(m[1]);
  const blockRe = /export\s*\{([^}]+)\}/g;
  for (const match of dts.matchAll(blockRe)) {
    const items = match[1].split(',').map((s) => s.trim());
    for (const item of items) {
      if (!item || /^type\s+/.test(item)) continue;
      const parts = item.split(/\s+as\s+/);
      const exported = parts[parts.length - 1].trim();
      if (exported) names.add(exported);
    }
  }
  return names;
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

test('every package.json export subpath has two-way .d.ts <-> runtime export parity', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const missingInDts = [];
  const missingInRuntime = [];

  for (const [subpath, target] of Object.entries(pkg.exports)) {
    const jsPath = path.join(ROOT, target.default);
    const dtsPath = path.join(ROOT, target.types);
    assert.ok(fs.existsSync(dtsPath), `missing .d.ts for ${subpath}`);
    const mod = await import(pathToFileURL(jsPath).href);
    const runtimeNames = new Set(Object.keys(mod).filter((n) => n !== 'default'));
    const dts = resolveDtsExports(dtsPath);

    for (const name of runtimeNames) {
      if (!dtsDeclaresExport(dts, name)) {
        missingInDts.push(`${subpath}: ${name}`);
      }
    }
    for (const name of collectDtsValueExports(dts)) {
      if (!runtimeNames.has(name)) {
        missingInRuntime.push(`${subpath}: ${name}`);
      }
    }
  }

  assert.deepEqual(missingInDts, [], `Runtime exports missing from .d.ts:\n${missingInDts.join('\n')}`);
  assert.deepEqual(missingInRuntime, [], `.d.ts value exports missing at runtime:\n${missingInRuntime.join('\n')}`);
});
