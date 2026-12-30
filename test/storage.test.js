import test from 'node:test';
import assert from 'node:assert/strict';
import { ZeroError } from '../src/result/index.js';
import {
  createMemoryBackend,
  createWebStorageBackend,
  createKvBackend,
  createDocumentStore,
  writeEnvelope,
  readEnvelope,
} from '../src/storage/index.js';

function createCountingKv() {
  const map = new Map();
  const ops = { gets: 0, puts: 0, deletes: 0 };
  return {
    ops,
    reset() {
      ops.gets = 0;
      ops.puts = 0;
      ops.deletes = 0;
    },
    async get(key, type) {
      ops.gets += 1;
      const val = map.get(key);
      if (val === undefined) return null;
      return type === 'json' ? JSON.parse(val) : val;
    },
    async put(key, value) {
      ops.puts += 1;
      map.set(key, String(value));
    },
    async delete(key) {
      ops.deletes += 1;
      map.delete(key);
    },
  };
}

test('memory, web-storage, and KV backends share consistent semantics', async () => {
  const mem = createMemoryBackend();
  assert.equal(mem.mode, 'memory');
  await mem.put('a', '1');
  assert.equal(await mem.get('a'), '1');
  await mem.delete('a');
  assert.equal(await mem.get('a'), null);
  await mem.put('b', '2');
  mem.clear();
  assert.equal(await mem.get('b'), null);

  // Quota error mapping on Web Storage
  const quotaStorage = {
    getItem: () => null,
    setItem: () => {
      const e = new Error('Quota exceeded');
      e.name = 'QuotaExceededError';
      throw e;
    },
    removeItem: () => {},
  };
  const webQuota = createWebStorageBackend(quotaStorage, { quotaMessage: 'Full' });
  assert.equal(webQuota.mode, 'web-storage');
  await assert.rejects(
    () => webQuota.put('k', 'v'),
    (e) => e instanceof ZeroError && e.code === 'storage.quota' && e.status === 507 && e.message === 'Full',
  );

  // Detached web storage falls back cleanly to memory
  const broken = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => {}, removeItem: () => {} };
  const webFallback = createWebStorageBackend(broken);
  assert.equal(await webFallback.get('x'), null);
  assert.equal(webFallback.mode, 'memory');
  await webFallback.put('x', '42');
  assert.equal(await webFallback.get('x'), '42');

  // KV backend validation
  assert.throws(() => createKvBackend({}), TypeError);
  const kv = createKvBackend(createCountingKv());
  assert.equal(kv.mode, 'kv');
  await kv.put('k1', '{"ok":true}');
  assert.equal(await kv.get('k1'), '{"ok":true}');
  await kv.delete('k1');
  assert.equal(await kv.get('k1'), null);
});

test('document store folds setActiveId, coalesces unchanged index writes, and honors coalesceMs=0', async () => {
  const rawKv = createCountingKv();
  const backend = createKvBackend(rawKv);
  const summaryEqual = (a, b) => a.name === b.name && a.score === b.score;
  const store = createDocumentStore({
    backend,
    indexKey: 'test:index',
    itemKey: (id) => `test:doc:${id}`,
    idField: 'campaignId',
    timestampField: 'lastPlayedUtc',
    coalesceMs: 60_000,
    summaryEqual,
  });

  rawKv.reset();
  await store.put('c1', { hp: 10 }, { campaignId: 'c1', name: 'Hero', score: 1, lastPlayedUtc: '2026-01-01T00:00:00.000Z' }, { setActive: true });
  assert.equal(rawKv.ops.puts, 2, 'new save writes doc + index (setActive folded)');
  assert.equal(await store.getActiveId(), 'c1');

  // Same activeId -> no write
  rawKv.reset();
  await store.setActiveId('c1');
  assert.equal(rawKv.ops.puts, 0);

  // Same summary within 60s -> only 1 put (doc only, index skipped)
  rawKv.reset();
  await store.put('c1', JSON.stringify({ hp: 9 }), { campaignId: 'c1', name: 'Hero', score: 1, lastPlayedUtc: '2026-01-01T00:00:30.000Z' }, { setActive: true });
  assert.equal(rawKv.ops.puts, 1);

  // Changed summary -> 2 puts
  rawKv.reset();
  await store.put('c1', { hp: 9 }, { campaignId: 'c1', name: 'Hero', score: 2, lastPlayedUtc: '2026-01-01T00:00:35.000Z' }, { setActive: true });
  assert.equal(rawKv.ops.puts, 2);

  // Past coalesce window -> 2 puts
  rawKv.reset();
  await store.put('c1', { hp: 8 }, { campaignId: 'c1', name: 'Hero', score: 2, lastPlayedUtc: '2026-01-01T00:02:00.000Z' }, { setActive: true });
  assert.equal(rawKv.ops.puts, 2);

  // Delete cleans active pointer
  await store.delete('c1');
  assert.equal(await store.getActiveId(), null);
  assert.equal((await store.list()).length, 0);

  // coalesceMs=0 always writes index
  const noCoalesce = createDocumentStore({
    backend: createKvBackend(rawKv),
    prefix: 'nc',
    coalesceMs: 0,
    summaryEqual,
  });
  await noCoalesce.put('n1', { x: 1 }, { id: 'n1', name: 'A', score: 1, lastPlayedUtc: '2026-01-01T00:00:00.000Z' }, { setActive: true });
  rawKv.reset();
  await noCoalesce.put('n1', { x: 2 }, { id: 'n1', name: 'A', score: 1, lastPlayedUtc: '2026-01-01T00:00:01.000Z' }, { setActive: true });
  assert.equal(rawKv.ops.puts, 2);
});

test('writeEnvelope and readEnvelope validate format, version bounds, raw fallback, and migrations', () => {
  const env = writeEnvelope(
    { gold: 10 },
    { format: 'demo-save', version: 1, meta: { name: 'A' }, now: () => '2026-01-01T00:00:00.000Z' },
  );
  assert.deepEqual(env, {
    format: 'demo-save',
    version: 1,
    exportedAtUtc: '2026-01-01T00:00:00.000Z',
    meta: { name: 'A' },
    state: { gold: 10 },
  });

  const migrated = readEnvelope(JSON.stringify(env), {
    format: 'demo-save',
    targetVersion: 3,
    migrations: {
      1: (s) => ({ ...s, silver: s.gold * 10 }),
      2: (s) => ({ ...s, v: 3 }),
    },
  });
  assert.equal(migrated.version, 3);
  assert.equal(migrated.migratedFrom, 1);
  assert.deepEqual(migrated.state, { gold: 10, silver: 100, v: 3 });
  assert.deepEqual(migrated.meta, { name: 'A' });

  // Raw fallback
  const raw = readEnvelope({ gold: 5 }, { format: 'demo-save', targetVersion: 1, allowRaw: true });
  assert.deepEqual(raw.state, { gold: 5 });

  // Errors
  assert.throws(() => readEnvelope('{bad', { format: 'demo-save' }), (e) => e.code === 'storage.invalid_json');
  assert.throws(() => readEnvelope({ format: 'other', version: 1, state: {} }, { format: 'demo-save' }), (e) => e.code === 'storage.invalid_format');
  assert.throws(() => readEnvelope({ format: 'demo-save', version: 9, state: {} }, { format: 'demo-save', targetVersion: 2 }), (e) => e.code === 'storage.unsupported_version');
  assert.throws(() => readEnvelope({ format: 'demo-save', version: 1, state: {} }, { format: 'demo-save', targetVersion: 2 }), (e) => e.code === 'storage.missing_migration');
});
