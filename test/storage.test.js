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
  createIndexedDbBackend,
  createFallbackBackend,
  migrateBackend,
} from '../src/storage/index.js';

/**
 * In-memory IDBFactory mock: async event dispatch, upgrade flow, per-transaction commit,
 * and fault injection (open error / blocked, put quota error, put generic error).
 */
function createMockIndexedDb() {
  const databases = new Map(); // name -> { version, stores: Map<string, Map> }
  const faults = { open: [], put: [] };
  const stats = { opens: 0, upgrades: 0, closes: 0 };
  const later = (fn) => setTimeout(fn, 0);

  function makeConnection(record) {
    const conn = {
      closed: false,
      onversionchange: null,
      objectStoreNames: { contains: (name) => record.stores.has(name) },
      createObjectStore(name) {
        record.stores.set(name, new Map());
      },
      close() {
        if (!conn.closed) stats.closes += 1;
        conn.closed = true;
      },
      transaction(storeName, mode) {
        if (conn.closed) {
          const e = new Error('The database connection is closing.');
          e.name = 'InvalidStateError';
          throw e;
        }
        if (!record.stores.has(storeName)) {
          const e = new Error(`No objectStore named ${storeName}`);
          e.name = 'NotFoundError';
          throw e;
        }
        const data = record.stores.get(storeName);
        const staged = new Map(data);
        const writes = []; // applied to `data` only on commit, so concurrent transactions do not clobber each other
        const tx = { mode, error: null, oncomplete: null, onerror: null, onabort: null };
        let pending = 0;
        let failed = false;
        const finish = () => {
          if (pending > 0) return;
          later(() => {
            if (failed) {
              tx.onerror?.();
              tx.onabort?.();
            } else {
              for (const [k, v, del] of writes) {
                if (del) data.delete(k);
                else data.set(k, v);
              }
              tx.oncomplete?.();
            }
          });
        };
        const request = (op) => {
          const req = { result: undefined, error: null, onsuccess: null, onerror: null };
          pending += 1;
          later(() => {
            try {
              req.result = op();
              req.onsuccess?.();
            } catch (error) {
              failed = true;
              req.error = error;
              tx.error = error;
              req.onerror?.();
            }
            pending -= 1;
            finish();
          });
          return req;
        };
        tx.objectStore = () => ({
          get: (key) => request(() => staged.get(key)),
          put: (value, key) => {
            if (mode !== 'readwrite') throw Object.assign(new Error('ReadOnlyError'), { name: 'ReadOnlyError' });
            return request(() => {
              const fault = faults.put.shift();
              if (fault === 'quota') throw Object.assign(new Error('Quota exceeded'), { name: 'QuotaExceededError', code: 22 });
              if (fault === 'error') throw Object.assign(new Error('Disk I/O'), { name: 'UnknownError' });
              staged.set(key, value);
              writes.push([key, value, false]);
              return key;
            });
          },
          delete: (key) => request(() => {
            staged.delete(key);
            writes.push([key, undefined, true]);
          }),
        });
        return tx;
      },
    };
    return conn;
  }

  const factory = {
    faults,
    stats,
    databases,
    open(name, version = 1) {
      stats.opens += 1;
      const req = { result: null, error: null, onsuccess: null, onerror: null, onblocked: null, onupgradeneeded: null };
      later(() => {
        const fault = faults.open.shift();
        if (fault === 'error') {
          req.error = Object.assign(new Error('open failed'), { name: 'UnknownError' });
          req.onerror?.();
          return;
        }
        if (fault === 'blocked') {
          req.onblocked?.();
          return;
        }
        let record = databases.get(name);
        if (!record) {
          record = { version: 0, stores: new Map() };
          databases.set(name, record);
        }
        req.result = makeConnection(record);
        if (version > record.version) {
          stats.upgrades += 1;
          record.version = version;
          req.onupgradeneeded?.();
        }
        req.onsuccess?.();
      });
      return req;
    },
  };
  return factory;
}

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
  // Storage errors carry status via options while keeping legacy null detail.
  assert.throws(() => readEnvelope('{bad', { format: 'demo-save' }), (e) => e instanceof ZeroError && e.status === 400 && e.detail === null && e.meta === null);
});

test('createIndexedDbBackend rejects cleanly without an injected factory', async () => {
  for (const indexedDB of [undefined, null, {}, { open: 'nope' }]) {
    const b = createIndexedDbBackend({ indexedDB });
    assert.equal(b.mode, 'indexeddb');
    await assert.rejects(() => b.ready(), Error);
    await assert.rejects(() => b.get('k'), Error);
    await assert.rejects(() => b.put('k', 'v'), Error);
    await assert.rejects(() => b.delete('k'), Error);
    b.close();
  }
  await assert.rejects(() => createIndexedDbBackend().ready(), Error);
});

test('createIndexedDbBackend CRUD, lazy open, missing key null, close and reopen', async () => {
  const idb = createMockIndexedDb();
  const b = createIndexedDbBackend({ indexedDB: idb, dbName: 'game', storeName: 'saves' });
  assert.equal(idb.stats.opens, 0, 'open is lazy');
  assert.equal(await b.get('missing'), null);
  assert.equal(idb.stats.opens, 1);
  assert.equal(idb.stats.upgrades, 1);
  assert.ok(idb.databases.get('game').stores.has('saves'));

  await b.put('a', 'hello');
  await b.put('n', 42);
  assert.equal(await b.get('a'), 'hello');
  assert.equal(await b.get('n'), '42', 'values are stringified');
  await b.put('a', 'Tiếng Việt có dấu ✓');
  assert.equal(await b.get('a'), 'Tiếng Việt có dấu ✓');
  await b.delete('a');
  assert.equal(await b.get('a'), null);
  await b.delete('never-existed');

  // Concurrent first ops share a single open.
  const idb2 = createMockIndexedDb();
  const b2 = createIndexedDbBackend({ indexedDB: idb2 });
  await Promise.all([b2.ready(), b2.put('x', '1'), b2.get('x'), b2.ready()]);
  assert.equal(idb2.stats.opens, 1);

  // close releases the connection; next op re-opens lazily and data persists.
  b.close();
  assert.equal(idb.stats.closes, 1);
  b.close();
  assert.equal(await b.get('n'), '42');
  assert.equal(idb.stats.opens, 2);
  assert.equal(idb.stats.upgrades, 1, 'existing store is not re-created');

  // A new backend on a higher version keeps existing stores and adds a missing one.
  const b3 = createIndexedDbBackend({ indexedDB: idb, dbName: 'game', storeName: 'other', version: 2 });
  await b3.put('k', 'v');
  assert.equal(await b3.get('k'), 'v');
  assert.equal(await b.get('n'), '42');
});

test('createIndexedDbBackend maps quota errors to storage.quota 507 and rolls back', async () => {
  const idb = createMockIndexedDb();
  const b = createIndexedDbBackend({ indexedDB: idb, quotaMessage: 'Disk full' });
  await b.put('k', 'old');
  idb.faults.put.push('quota');
  await assert.rejects(
    () => b.put('k', 'new'),
    (e) => e instanceof ZeroError && e.code === 'storage.quota' && e.status === 507 && e.message === 'Disk full',
  );
  assert.equal(await b.get('k'), 'old', 'aborted transaction leaves prior value');

  idb.faults.put.push('error');
  await assert.rejects(() => b.put('k', 'x'), (e) => !(e instanceof ZeroError) && e.name === 'UnknownError');
  await b.put('k', 'recovered');
  assert.equal(await b.get('k'), 'recovered');
});

test('createIndexedDbBackend recovers from open error and blocked by retrying', async () => {
  const idb = createMockIndexedDb();
  const b = createIndexedDbBackend({ indexedDB: idb });
  idb.faults.open.push('error');
  await assert.rejects(() => b.ready(), (e) => e.name === 'UnknownError');
  idb.faults.open.push('blocked');
  await assert.rejects(() => b.get('k'), /blocked/);
  await b.ready();
  await b.put('k', 'v');
  assert.equal(await b.get('k'), 'v');
  assert.equal(idb.stats.opens, 3);

  // Factory whose open() throws synchronously also rejects cleanly.
  const throwing = createIndexedDbBackend({ indexedDB: { open() { throw new Error('SecurityError'); } } });
  await assert.rejects(() => throwing.ready(), /SecurityError/);
});

test('createIndexedDbBackend integrates with createDocumentStore', async () => {
  const idb = createMockIndexedDb();
  const store = createDocumentStore({ backend: createIndexedDbBackend({ indexedDB: idb }), prefix: 'save' });
  assert.equal(store.mode, 'indexeddb');
  await store.put('s1', { hp: 10 }, { id: 's1', name: 'A' }, { setActive: true });
  await store.put('s2', { hp: 5 }, { id: 's2', name: 'B' });
  assert.deepEqual(await store.get('s1'), { hp: 10 });
  assert.equal(await store.getActiveId(), 's1');
  assert.deepEqual((await store.list()).map((m) => m.id), ['s2', 's1']);
  await store.delete('s1');
  assert.equal(await store.get('s1'), null);
  assert.equal(await store.getActiveId(), null);
});

test('createFallbackBackend locks onto a healthy primary or degrades past failing ones', async () => {
  assert.throws(() => createFallbackBackend([]), TypeError);
  assert.throws(() => createFallbackBackend(null), TypeError);
  assert.throws(() => createFallbackBackend([{}]), TypeError);

  // Healthy primary.
  const idb = createMockIndexedDb();
  const primary = createIndexedDbBackend({ indexedDB: idb });
  const mem = createMemoryBackend();
  const healthy = createFallbackBackend([primary, mem]);
  assert.equal(healthy.mode, 'pending');
  await healthy.put('k', 'v');
  assert.equal(healthy.mode, 'indexeddb');
  assert.equal(await primary.get('k'), 'v');
  assert.equal(await mem.get('k'), null);
  assert.equal(await healthy.resolve(), primary);

  // Failing primary (no factory) and a throwing ready() degrade to memory.
  let probes = 0;
  const throwingReady = { mode: 'broken', async ready() { probes += 1; throw new Error('nope'); }, get: async () => null, put: async () => {}, delete: async () => {} };
  const mem2 = createMemoryBackend();
  const degraded = createFallbackBackend([createIndexedDbBackend({}), throwingReady, mem2]);
  const [r1, r2] = await Promise.all([degraded.resolve(), degraded.resolve()]);
  assert.equal(r1, mem2);
  assert.equal(r2, mem2);
  assert.equal(degraded.mode, 'memory');
  await degraded.put('x', '1');
  assert.equal(await mem2.get('x'), '1');
  assert.equal(await degraded.get('x'), '1');
  await degraded.delete('x');
  assert.equal(await degraded.get('x'), null);
  assert.equal(probes, 1, 'probe runs once and then stays locked');

  // All failing -> rejects, then retries on next call.
  let attempts = 0;
  const flaky = { mode: 'flaky', async ready() { attempts += 1; if (attempts === 1) throw new Error('down'); }, get: async () => 'ok', put: async () => {}, delete: async () => {} };
  const onlyFlaky = createFallbackBackend([flaky]);
  await assert.rejects(() => onlyFlaky.get('a'), /down/);
  assert.equal(onlyFlaky.mode, 'pending');
  assert.equal(await onlyFlaky.get('a'), 'ok');
  assert.equal(onlyFlaky.mode, 'flaky');
});

test('migrateBackend copies once, honors markerKey idempotency, and deleteSource', async () => {
  const from = createMemoryBackend();
  const to = createMemoryBackend();
  await from.put('a', '1');
  await from.put('b', '2');
  const first = await migrateBackend({ from, to, keys: ['a', 'b', 'missing'], markerKey: 'migrated:v1' });
  assert.deepEqual(first, { migrated: 2, skipped: false });
  assert.equal(await to.get('a'), '1');
  assert.equal(await to.get('b'), '2');
  assert.equal(await to.get('missing'), null);
  assert.equal(await to.get('migrated:v1'), '1');
  assert.equal(await from.get('a'), '1', 'source kept by default');

  await from.put('a', 'changed');
  const second = await migrateBackend({ from, to, keys: ['a', 'b'], markerKey: 'migrated:v1' });
  assert.deepEqual(second, { migrated: 0, skipped: true });
  assert.equal(await to.get('a'), '1', 'idempotent: no overwrite after marker');

  // deleteSource into IndexedDB, no marker.
  const idbTo = createIndexedDbBackend({ indexedDB: createMockIndexedDb() });
  const third = await migrateBackend({ from, to: idbTo, keys: new Set(['a', 'b']), deleteSource: true });
  assert.deepEqual(third, { migrated: 2, skipped: false });
  assert.equal(await idbTo.get('a'), 'changed');
  assert.equal(await from.get('a'), null);
  assert.equal(await from.get('b'), null);
  assert.deepEqual(await migrateBackend({ from, to: idbTo, keys: [] }), { migrated: 0, skipped: false });

  await assert.rejects(() => migrateBackend({ from, to, keys: null }), TypeError);
  await assert.rejects(() => migrateBackend({ from: null, to, keys: [] }), TypeError);
});

test('createIndexedDbBackend reopens cleanly when connection closes unexpectedly', async () => {
  let lastConn = null;
  let opens = 0;
  const storeMap = new Map();
  const makeReq = (executor) => {
    const req = { result: undefined, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
    queueMicrotask(() => executor(req));
    return req;
  };
  const factory = {
    open() {
      opens += 1;
      return makeReq((req) => {
        const conn = {
          onversionchange: null,
          onclose: null,
          objectStoreNames: { contains: () => true },
          createObjectStore() {},
          close() {},
          transaction() {
            const tx = { oncomplete: null, onerror: null, onabort: null, error: null };
            const finish = () => queueMicrotask(() => tx.oncomplete?.());
            tx.objectStore = () => ({
              get(k) { return makeReq((r) => { r.result = storeMap.has(k) ? storeMap.get(k) : undefined; r.onsuccess?.(); finish(); }); },
              put(v, k) { return makeReq((r) => { storeMap.set(k, v); r.result = k; r.onsuccess?.(); finish(); }); },
              delete(k) { return makeReq((r) => { storeMap.delete(k); r.result = undefined; r.onsuccess?.(); finish(); }); },
            });
            return tx;
          },
        };
        lastConn = conn;
        req.result = conn;
        req.onsuccess?.();
      });
    },
  };

  const b = createIndexedDbBackend({ indexedDB: factory, dbName: 'reopen_db', storeName: 'kv' });
  await b.put('k', 'v1');
  assert.equal(opens, 1);
  // Simulate browser abruptly closing the connection.
  lastConn.onclose?.();
  assert.equal(await b.get('k'), 'v1');
  assert.equal(opens, 2, 'connection should reopen after unexpected onclose');
});

/** Native-style KV mock with metadata, list pagination (pageSize), and call recording. */
function createNativeKv({ pageSize = 2, withList = true, withMeta = true } = {}) {
  const map = new Map(); // key -> { value, metadata, expiration }
  const calls = { get: [], put: [], delete: [], list: [], getWithMetadata: [] };
  const kv = {
    calls,
    map,
    reset() {
      for (const k of Object.keys(calls)) calls[k].length = 0;
    },
    async get(key, type) {
      calls.get.push([key, type]);
      return map.has(key) ? map.get(key).value : null;
    },
    async put(...args) {
      calls.put.push(args);
      const [key, value, opts] = args;
      map.set(key, { value: String(value), metadata: opts?.metadata ?? null, expiration: opts?.expiration ?? null });
    },
    async delete(key) {
      calls.delete.push([key]);
      map.delete(key);
    },
  };
  if (withList) {
    kv.list = async (opts = {}) => {
      calls.list.push(opts);
      const names = [...map.keys()].filter((k) => k.startsWith(opts.prefix ?? '')).sort();
      const start = opts.cursor ? Number(opts.cursor.slice(1)) : 0;
      const size = opts.limit ?? pageSize;
      const slice = names.slice(start, start + size);
      const done = start + size >= names.length;
      const keys = slice.map((name) => {
        const rec = map.get(name);
        const k = { name };
        if (rec.metadata != null) k.metadata = rec.metadata;
        if (rec.expiration != null) k.expiration = rec.expiration;
        return k;
      });
      return done ? { keys, list_complete: true } : { keys, list_complete: false, cursor: `c${start + size}` };
    };
  }
  if (withMeta) {
    kv.getWithMetadata = async (key, type) => {
      calls.getWithMetadata.push([key, type]);
      const rec = map.get(key);
      return rec ? { value: rec.value, metadata: rec.metadata } : { value: null, metadata: null };
    };
  }
  return kv;
}

test('createKvBackend forwards metadata/TTL as 3-arg put and keeps 2-arg put otherwise', async () => {
  const raw = createNativeKv();
  const kv = createKvBackend(raw);
  assert.equal(kv.hasMetadata, true);

  await kv.put('a', 1);
  await kv.put('b', 'x', {});
  await kv.put('c', 'x', { metadata: undefined, unrelated: 5 });
  await kv.put('d', 'x', null);
  assert.deepEqual(raw.calls.put.map((c) => c.length), [2, 2, 2, 2], 'no defined options -> 2-arg form');
  assert.deepEqual(raw.calls.put[0], ['a', '1']);

  raw.reset();
  await kv.put('e', 'v', { metadata: { n: 1 }, expirationTtl: 120, expiration: undefined, junk: true });
  await kv.put('f', 'v', { expiration: 1_900_000_000 });
  assert.deepEqual(raw.calls.put[0], ['e', 'v', { metadata: { n: 1 }, expirationTtl: 120 }]);
  assert.deepEqual(raw.calls.put[1], ['f', 'v', { expiration: 1_900_000_000 }]);

  // Minimal 2-arg mock still works and reports no metadata support.
  const minimal = createKvBackend(createCountingKv());
  assert.equal(minimal.hasMetadata, false);
  await minimal.put('k', 'v');
  assert.equal(await minimal.get('k'), 'v');
});

test('createKvBackend getWithMetadata uses native call or falls back to get', async () => {
  const raw = createNativeKv();
  const kv = createKvBackend(raw);
  await kv.put('k', 'Tiếng Việt', { metadata: { name: 'Lưu 1' } });
  assert.deepEqual(await kv.getWithMetadata('k'), { value: 'Tiếng Việt', metadata: { name: 'Lưu 1' } });
  assert.deepEqual(raw.calls.getWithMetadata.at(-1), ['k', 'text']);
  assert.deepEqual(await kv.getWithMetadata('missing'), { value: null, metadata: null });

  // A null native result is normalized.
  const odd = createKvBackend({ ...createCountingKv(), getWithMetadata: async () => null });
  assert.deepEqual(await odd.getWithMetadata('x'), { value: null, metadata: null });

  const fallback = createKvBackend(createCountingKv());
  await fallback.put('k', 'v');
  assert.deepEqual(await fallback.getWithMetadata('k'), { value: 'v', metadata: null });
  assert.deepEqual(await fallback.getWithMetadata('none'), { value: null, metadata: null });
});

test('createKvBackend list/listAll paginate and throw storage.unsupported without kv.list', async () => {
  const raw = createNativeKv({ pageSize: 2 });
  const kv = createKvBackend(raw);
  for (const id of ['a', 'b', 'c', 'd', 'e']) await kv.put(`p:${id}`, id, { metadata: { id } });
  await kv.put('other', 'z');

  const page1 = await kv.list({ prefix: 'p:' });
  assert.deepEqual(raw.calls.list.at(-1), { prefix: 'p:' }, 'only defined fields are passed');
  assert.equal(page1.keys.length, 2);
  assert.equal(page1.listComplete, false);
  assert.equal(page1.cursor, 'c2');
  const page2 = await kv.list({ prefix: 'p:', cursor: page1.cursor, limit: 10 });
  assert.deepEqual(raw.calls.list.at(-1), { prefix: 'p:', cursor: 'c2', limit: 10 });
  assert.equal(page2.listComplete, true);
  assert.equal(page2.cursor, null);
  await kv.list();
  assert.deepEqual(raw.calls.list.at(-1), {});

  raw.reset();
  const all = await kv.listAll('p:');
  assert.equal(raw.calls.list.length, 3, '5 keys / page size 2 -> 3 pages');
  assert.deepEqual(all.map((k) => k.name), ['p:a', 'p:b', 'p:c', 'p:d', 'p:e']);
  assert.deepEqual(all[0], { name: 'p:a', metadata: { id: 'a' }, expiration: null });
  assert.equal((await kv.listAll()).length, 6);

  // Missing list_complete defaults to complete; empty page normalized.
  const empty = createKvBackend({ ...createCountingKv(), list: async () => ({}) });
  assert.deepEqual(await empty.list(), { keys: [], listComplete: true, cursor: null });
  assert.deepEqual(await empty.listAll('x'), []);

  // A stuck cursor cannot loop forever.
  let stuckCalls = 0;
  const stuck = createKvBackend({
    ...createCountingKv(),
    list: async () => {
      stuckCalls += 1;
      return { keys: [{ name: 'k' }], list_complete: false, cursor: 'same' };
    },
  });
  assert.equal((await stuck.listAll()).length, 2);
  assert.equal(stuckCalls, 2);

  const noList = createKvBackend(createNativeKv({ withList: false }));
  assert.equal(noList.hasMetadata, false);
  for (const fn of [() => noList.list(), () => noList.listAll('p:')]) {
    await assert.rejects(fn, (e) => e instanceof ZeroError && e.code === 'storage.unsupported' && e.status === 501);
  }
});

test('createMemoryBackend stores metadata, honors TTL lazily, and paginates with offset cursors', async () => {
  let nowMs = 1_000_000;
  const mem = createMemoryBackend({ now: () => nowMs });
  assert.equal(mem.hasMetadata, true);

  const meta = { name: 'Hero', tags: ['a'] };
  await mem.put('save:item:1', 'doc1', { metadata: meta });
  meta.name = 'mutated';
  assert.deepEqual(await mem.getWithMetadata('save:item:1'), { value: 'doc1', metadata: { name: 'Hero', tags: ['a'] } });
  const read = await mem.getWithMetadata('save:item:1');
  read.metadata.tags.push('x');
  assert.deepEqual((await mem.getWithMetadata('save:item:1')).metadata.tags, ['a'], 'returned metadata is a copy');
  assert.deepEqual(await mem.getWithMetadata('nope'), { value: null, metadata: null });

  // Plain put clears metadata (KV parity).
  await mem.put('save:item:1', 'doc1b');
  assert.deepEqual(await mem.getWithMetadata('save:item:1'), { value: 'doc1b', metadata: null });

  // TTL in seconds, evaluated lazily against the injected clock.
  await mem.put('ttl', 'v', { expirationTtl: 60 });
  assert.equal((await mem.list({ prefix: 'ttl' })).keys[0].expiration, 1000 + 60);
  nowMs += 59_000;
  assert.equal(await mem.get('ttl'), 'v');
  nowMs += 1_000;
  assert.equal(await mem.get('ttl'), null);
  assert.equal((await mem.list({ prefix: 'ttl' })).keys.length, 0);
  await mem.put('abs', 'v', { expiration: nowMs / 1000 + 5 });
  nowMs += 5_000;
  assert.deepEqual(await mem.getWithMetadata('abs'), { value: null, metadata: null });
  await assert.rejects(() => mem.put('bad', 'v', { expirationTtl: -1 }), RangeError);
  await assert.rejects(() => mem.put('bad', 'v', { expiration: Number.NaN }), RangeError);

  // Deterministic lexicographic pagination with numeric offset cursors.
  for (const id of ['c', 'a', 'e', 'b', 'd']) await mem.put(`p:${id}`, id, { metadata: { id } });
  const p1 = await mem.list({ prefix: 'p:', limit: 2 });
  assert.deepEqual(p1.keys.map((k) => k.name), ['p:a', 'p:b']);
  assert.deepEqual(p1.keys[0], { name: 'p:a', metadata: { id: 'a' }, expiration: null });
  assert.equal(p1.cursor, '2');
  assert.equal(p1.listComplete, false);
  const p2 = await mem.list({ prefix: 'p:', limit: 2, cursor: p1.cursor });
  assert.deepEqual(p2.keys.map((k) => k.name), ['p:c', 'p:d']);
  const p3 = await mem.list({ prefix: 'p:', limit: 2, cursor: p2.cursor });
  assert.deepEqual(p3, { keys: [{ name: 'p:e', metadata: { id: 'e' }, expiration: null }], listComplete: true, cursor: null });
  assert.deepEqual(await mem.list({ prefix: 'p:', cursor: '99' }), { keys: [], listComplete: true, cursor: null });
  await assert.rejects(() => mem.list({ cursor: 'abc' }), (e) => e instanceof ZeroError && e.code === 'storage.invalid_cursor');
  await assert.rejects(() => mem.list({ limit: 0 }), RangeError);

  const all = await mem.listAll('p:');
  assert.deepEqual(all.map((k) => k.metadata.id), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(await mem.listAll('zzz'), []);
  mem.clear();
  assert.deepEqual(await mem.listAll(), []);
});

test('document store metadata mode: 1 PUT per save, 0 index writes, single-pass list and delete', async () => {
  const raw = createNativeKv({ pageSize: 2 });
  const backend = createKvBackend(raw);
  const store = createDocumentStore({ backend, prefix: 'save', useBackendMetadata: true });
  assert.equal(store.usesBackendMetadata, true);

  for (const n of [1, 2, 3]) {
    raw.reset();
    const entry = await store.put(`s${n}`, { hp: n }, { name: `Hero ${n}`, score: n });
    assert.deepEqual(entry, { name: `Hero ${n}`, score: n, id: `s${n}` });
    assert.equal(raw.calls.put.length, 1, 'exactly one PUT per save');
    assert.equal(raw.calls.get.length, 0, 'no index read');
    assert.deepEqual(raw.calls.put[0], [`save:item:s${n}`, JSON.stringify({ hp: n }), { metadata: entry }]);
  }
  assert.equal(raw.map.has('save:index'), false, 'index key never written');

  raw.reset();
  const listed = await store.list();
  assert.deepEqual(listed.map((m) => m.id), ['s1', 's2', 's3']);
  assert.equal(raw.calls.get.length, 0);
  assert.equal(raw.calls.list.length, 2, 'paginated listAll over item prefix');
  assert.ok(raw.calls.list.every((c) => c.prefix === 'save:item:'));
  assert.deepEqual(await store.get('s2'), { hp: 2 });

  raw.reset();
  await store.delete('s2');
  assert.equal(raw.calls.delete.length, 1);
  assert.equal(raw.calls.put.length, 0, 'delete writes no index');
  assert.deepEqual((await store.list()).map((m) => m.id), ['s1', 's3']);

  // Active pointer: written only on change, cleared when the active doc is deleted.
  raw.reset();
  await store.put('s1', { hp: 9 }, { name: 'Hero 1' }, { setActive: true });
  assert.equal(raw.calls.put.length, 2, 'doc + active pointer on first activation');
  raw.reset();
  await store.put('s1', { hp: 8 }, { name: 'Hero 1' }, { setActive: true });
  assert.equal(raw.calls.put.length, 1, 'unchanged active pointer -> single PUT');
  assert.equal(await store.getActiveId(), 's1');
  assert.deepEqual(await store.readIndex(), {
    activeId: 's1',
    items: [{ name: 'Hero 1', id: 's1' }, { name: 'Hero 3', score: 3, id: 's3' }],
  });
  await store.delete('s1');
  assert.equal(await store.getActiveId(), null);
  raw.reset();
  await store.setActiveId(null);
  assert.equal(raw.calls.put.length, 0);
});

test('document store metadata mode honors keyPrefix, custom mappers, and falls back without support', async () => {
  const mem = createMemoryBackend();
  await mem.put('g:', 'not-a-doc');
  const store = createDocumentStore({
    backend: mem,
    useBackendMetadata: true,
    keyPrefix: 'g:s:',
    idField: 'slot',
    toMetadata: (entry) => ({ n: entry.name, s: entry.slot }),
    fromMetadata: (id, m) => (m ? { slot: id, name: m.n } : null),
  });
  await store.put('1', '{"x":1}', { name: 'Một' });
  await store.put('2', '{"x":2}', { name: 'Hai' });
  await mem.put('g:s:3', '{"x":3}'); // no metadata -> skipped by fromMetadata
  assert.deepEqual(await mem.getWithMetadata('g:s:1'), { value: '{"x":1}', metadata: { n: 'Một', s: '1' } });
  assert.deepEqual(await store.list(), [{ slot: '1', name: 'Một' }, { slot: '2', name: 'Hai' }]);
  assert.deepEqual(await store.get('1'), { x: 1 });

  // Default mapper skips metadata-less entries and backfills idField.
  const plain = createDocumentStore({ backend: mem, useBackendMetadata: true, keyPrefix: 'g:s:', idField: 'slot' });
  assert.deepEqual((await plain.list()).map((m) => m.slot), ['1', '2']);

  // Custom itemKey without keyPrefix is rejected in metadata mode.
  assert.throws(() => createDocumentStore({ backend: mem, useBackendMetadata: true, itemKey: (id) => `x/${id}` }), TypeError);

  // Backend without metadata support -> classic index mode, unchanged write pattern.
  const rawKv = createCountingKv();
  const legacy = createDocumentStore({ backend: createKvBackend(rawKv), useBackendMetadata: true });
  assert.equal(legacy.usesBackendMetadata, false);
  await legacy.put('a', { v: 1 }, { id: 'a' });
  assert.equal(rawKv.ops.puts, 2, 'doc + index');
  assert.deepEqual((await legacy.list()).map((m) => m.id), ['a']);

  // Default (flag off) on a metadata-capable backend keeps index mode with 2-arg puts.
  const raw = createNativeKv();
  const off = createDocumentStore({ backend: createKvBackend(raw), prefix: 'd' });
  assert.equal(off.usesBackendMetadata, false);
  await off.put('a', { v: 1 }, { id: 'a' });
  assert.deepEqual(raw.calls.put.map((c) => [c[0], c.length]), [['d:item:a', 2], ['d:index', 2]]);
});
