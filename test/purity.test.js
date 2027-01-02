import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');

/** @param {string} dir @returns {string[]} */
function listJsFiles(dir) {
  /** @type {string[]} */
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listJsFiles(full));
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

const FORBIDDEN_UNIVERSAL = [
  /from\s+['"]node:/,
  /import\s*\(\s*['"]node:/,
  /\brequire\s*\(/,
  /\bprocess\./,
  /\bBuffer\b/,
  /\bwindow\./,
  /\bdocument\./,
  /\bMath\.random\s*\(/,
  /\beval\s*\(/,
  /\bnew\s+Function\b/,
];

const DETERMINISTIC_MODULES = new Set([
  'result', 'math', 'rng', 'graph', 'wire', 'bytes', 'validate', 'events', 'hash', 'http', 'geom', 'ecs', 'text',
  'spatial', 'color', 'codec', 'search', 'table', 'csv', 'i18n', 'expr', 'signal', 'noise',
]);

test('all src modules satisfy WinterCG / ES2022 universal purity', () => {
  const files = listJsFiles(SRC);
  assert.ok(files.length >= 37, 'expected root barrel and 36 domain modules');
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);
    for (const pattern of FORBIDDEN_UNIVERSAL) {
      assert.equal(pattern.test(source), false, `${rel} matched forbidden universal pattern ${pattern}`);
    }
    const mod = path.relative(SRC, file).split(path.sep)[0];
    if (DETERMINISTIC_MODULES.has(mod)) {
      assert.equal(/\bDate\.|\bnew\s+Date\b/.test(source), false, `${rel} must not use wall-clock Date`);
    }
  }
});

test('all package.json export subpaths resolve and import cleanly', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.dependencies, undefined, 'ZeroJs must declare zero runtime dependencies');
  assert.equal(pkg.sideEffects, false);
  for (const [subpath, target] of Object.entries(pkg.exports)) {
    assert.ok(fs.existsSync(path.join(ROOT, target.default)), `missing JS entry for ${subpath}`);
    assert.ok(fs.existsSync(path.join(ROOT, target.types)), `missing .d.ts entry for ${subpath}`);
    const ns = await import(new URL(target.default, `file://${ROOT}/`).href);
    assert.ok(Object.keys(ns).length > 0, `empty export namespace for ${subpath}`);
  }
});
