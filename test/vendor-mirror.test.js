import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mirrorZeroJs, buildImportMap } from '../scripts/vendor-mirror.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** @param {string} root @param {Record<string, string>} mods */
async function writeFixture(root, mods) {
  for (const [mod, source] of Object.entries(mods)) {
    await fs.mkdir(path.join(root, 'src', mod), { recursive: true });
    await fs.writeFile(path.join(root, 'src', mod, 'index.js'), source, 'utf8');
  }
}

test('mirrors transitive deps (codec -> hash, bytes, result), rewrites imports, and prunes stale .js via unlink', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'zerojs-vendor-'));
  try {
    const fixtureRoot = path.join(tmp, 'zerojs');
    await writeFixture(fixtureRoot, {
      codec: "import { fnv } from '../hash/index.js';\nimport { ByteWriter } from \"../bytes/index.js\";\nimport { ok } from '../result/index.js';\nexport const codec = 1;\n",
      hash: "import { toHex } from '../bytes/index.js';\nexport const fnv = 1;\n",
      bytes: 'export const ByteWriter = 1; export const toHex = 1;\n',
      result: 'export const ok = 1;\n',
      text: 'export const unused = 1;\n',
    });
    const destDir = path.join(tmp, 'vendor');

    const first = await mirrorZeroJs({ zeroJsRoot: fixtureRoot, destDir, modules: ['codec'] });
    assert.deepEqual(first.files, ['bytes.js', 'codec.js', 'hash.js', 'result.js']);
    assert.equal(first.updated, 4);
    assert.deepEqual(first.pruned, []);
    const codec = await fs.readFile(path.join(destDir, 'codec.js'), 'utf8');
    assert.match(codec, /from '\.\/hash\.js'/);
    assert.match(codec, /from "\.\/bytes\.js"/);
    assert.match(codec, /from '\.\/result\.js'/);
    assert.doesNotMatch(codec, /\.\.\//);

    // Idempotent re-run writes nothing.
    const second = await mirrorZeroJs({ zeroJsRoot: path.join(fixtureRoot, 'src'), destDir, modules: ['codec', 'codec'] });
    assert.equal(second.updated, 0);

    // Stale artifacts: prune=false keeps them; prune=true unlinks only top-level stale .js.
    await fs.writeFile(path.join(destDir, 'stale.js'), 'old', 'utf8');
    await fs.writeFile(path.join(destDir, 'notes.txt'), 'keep', 'utf8');
    await fs.mkdir(path.join(destDir, 'nested'));
    await fs.writeFile(path.join(destDir, 'nested', 'deep.js'), 'keep', 'utf8');
    const kept = await mirrorZeroJs({ zeroJsRoot: fixtureRoot, destDir, modules: ['codec'] });
    assert.deepEqual(kept.pruned, []);
    await fs.access(path.join(destDir, 'stale.js'));

    const pruned = await mirrorZeroJs({ zeroJsRoot: fixtureRoot, destDir, modules: ['hash'], prune: true });
    assert.deepEqual(pruned.files, ['bytes.js', 'hash.js']);
    assert.deepEqual(pruned.pruned, ['codec.js', 'result.js', 'stale.js']);
    const remaining = (await fs.readdir(destDir)).sort();
    assert.deepEqual(remaining, ['bytes.js', 'hash.js', 'nested', 'notes.txt']);
    await fs.access(path.join(destDir, 'nested', 'deep.js'));

    await assert.rejects(mirrorZeroJs({ zeroJsRoot: fixtureRoot, destDir, modules: ['missing'] }), /ZeroJs subpath not found/);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('mirrors the real src tree with dependency rewriting (codec -> hash, bytes, result; storage -> async)', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'zerojs-vendor-real-'));
  try {
    const { files } = await mirrorZeroJs({ zeroJsRoot: ROOT, destDir: tmp, modules: ['codec', 'storage', 'http', 'crypto', 'stream', 'ratelimit', 'sync', 'noise', 'net'] });
    for (const f of ['codec.js', 'hash.js', 'bytes.js', 'result.js', 'storage.js', 'storage--backends.js', 'storage--document-store.js', 'storage--envelope.js', 'http.js', 'http--server.js', 'http--auth.js', 'http--client.js', 'async.js', 'resilience.js', 'crypto.js', 'stream.js', 'wire.js', 'ratelimit.js', 'sync.js', 'noise.js', 'rng.js', 'net.js', 'collections.js']) {
      assert.ok(files.includes(f), `missing ${f}`);
    }
    for (const f of files) assert.doesNotMatch(await fs.readFile(path.join(tmp, f), 'utf8'), /from\s+['"]\.\.\//);
    const { pathToFileURL } = await import('node:url');
    const mirroredStorage = await import(pathToFileURL(path.join(tmp, 'storage.js')).href);
    const mirroredHttp = await import(pathToFileURL(path.join(tmp, 'http.js')).href);
    const mirroredCrypto = await import(pathToFileURL(path.join(tmp, 'crypto.js')).href);
    const mirroredRateLimit = await import(pathToFileURL(path.join(tmp, 'ratelimit.js')).href);
    assert.equal(typeof mirroredStorage.createMemoryBackend, 'function');
    assert.equal(typeof mirroredHttp.createRouter, 'function');
    assert.equal(typeof mirroredHttp.verifyToken, 'function');
    assert.equal(typeof mirroredCrypto.signJwt, 'function');
    assert.equal(typeof mirroredRateLimit.createGcraLimiter, 'function');
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('buildImportMap emits sorted subpath mappings with optional version query', () => {
  const plain = buildImportMap({ modules: ['text', 'bytes', 'codec', 'bytes'] });
  assert.deepEqual(Object.keys(plain), ['@kzxl/zerojs/bytes', '@kzxl/zerojs/codec', '@kzxl/zerojs/text']);
  assert.deepEqual(plain, {
    '@kzxl/zerojs/bytes': '/engine/vendor/zerojs/bytes.js',
    '@kzxl/zerojs/codec': '/engine/vendor/zerojs/codec.js',
    '@kzxl/zerojs/text': '/engine/vendor/zerojs/text.js',
  });
  const versioned = buildImportMap({ prefix: '/static/zjs/', modules: ['rng'], version: '0.6.0' });
  assert.deepEqual(versioned, { '@kzxl/zerojs/rng': '/static/zjs/rng.js?v=0.6.0' });
  assert.deepEqual(buildImportMap({ modules: [] }), {});
  assert.throws(() => buildImportMap({ modules: ['../evil'] }), /Invalid ZeroJs subpath/);
});
