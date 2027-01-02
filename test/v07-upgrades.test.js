import test from 'node:test';
import assert from 'node:assert/strict';
import { timingSafeEqual, readVarUint, ByteWriter, ByteReader } from '../src/bytes/index.js';
import { sha256, sha256Hex } from '../src/hash/index.js';
import { updateCrc16, crc16 } from '../src/wire/index.js';
import { clampInt, scalePermille } from '../src/math/index.js';
import { createSplitMix64, createMulberry32 } from '../src/rng/index.js';
import { sleep, withTimeout, retry, CircuitBreaker, TokenBucket } from '../src/resilience/index.js';
import { Semaphore, debounce, throttle } from '../src/async/index.js';
import { RingDeque, LruTtlCache, ObjectPool } from '../src/collections/index.js';
import { createGraph, bfsBounded, aStar, createPathScratch, shortestPath } from '../src/graph/index.js';
import { v, safeParse } from '../src/validate/index.js';
import { encodeSnapshot, decodeSnapshot, diffState, applyPatch } from '../src/codec/index.js';
import { createSearchIndex } from '../src/search/index.js';
import { createColumnTable } from '../src/table/index.js';
import { createFixedStep, createStateMachine } from '../src/ecs/index.js';
import { createSpatialHash, createQuadtree } from '../src/spatial/index.js';
import { smoothstep, createViewport, createCamera2D } from '../src/geom/index.js';
import { formatBytes, slugify } from '../src/text/index.js';
import { lerpRgba, hslToRgb } from '../src/color/index.js';
import { createEventBus } from '../src/events/index.js';
import { createLogger, createMemorySink, redactObject } from '../src/log/index.js';
import { createLazyRegistry, createIdlePrefetcher, createResourceLoader } from '../src/lazy/index.js';
import { serializeCookie, readJsonBody, createRouter, parseQuery, withEtag, createJsonClient } from '../src/http/index.js';
import {
  createMemoryBackend,
  createWebStorageBackend,
  createKvBackend,
  createIndexedDbBackend,
  createFallbackBackend,
  createDocumentStore,
  writeEnvelope,
  readEnvelope,
} from '../src/storage/index.js';

test('v0.7 bytes: timingSafeEqual and overlong readVarUint guard', () => {
  const a = new Uint8Array([1, 2, 3, 4]);
  const b = new Uint8Array([1, 2, 3, 4]);
  const c = new Uint8Array([1, 2, 3, 5]);
  const d = new Uint8Array([1, 2, 3]);
  assert.equal(timingSafeEqual(a, b), true);
  assert.equal(timingSafeEqual(a, c), false);
  assert.equal(timingSafeEqual(a, d), false);
  assert.throws(() => timingSafeEqual(/** @type {any} */ ('abc'), b), TypeError);

  const overlong = new Uint8Array(150).fill(0x80);
  overlong[149] = 0;
  assert.throws(() => readVarUint(overlong), RangeError);
  const w = new ByteWriter(16).writeVarUint(123456).writeUtf8('Xin chào');
  const r = new ByteReader(w.view());
  assert.equal(r.readVarUint(), 123456);
  assert.equal(r.readUtf8(), 'Xin chào');
});

test('v0.7 hash: sha256 and sha256Hex match NIST vector for "abc"', async () => {
  const expected = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  assert.equal(await sha256Hex('abc'), expected);
  const digest = await sha256(new TextEncoder().encode('abc'));
  assert.equal(digest.length, 32);
  assert.equal(digest[0], 0xba);
});

test('v0.7 wire/math/rng boundary fixes', () => {
  const buf = new Uint8Array([1, 2, 3]);
  assert.equal(crc16(new Uint8Array(0)), 0);
  assert.throws(() => updateCrc16(0xffff, buf, -1, 1), RangeError);
  assert.throws(() => updateCrc16(0xffff, buf, 2, 5), RangeError);

  assert.equal(clampInt(5.7, 1.9, 4.9), 4);
  assert.equal(scalePermille(9007199254740499, 1, 'round'), 9007199254740);

  const rng = createSplitMix64('0X10');
  rng.setState('0X20');
  assert.equal(rng.getState(), '0000000000000020');
  rng.setState(42);
  assert.equal(rng.getState(), '000000000000002a');
  assert.throws(() => createMulberry32(1).pickWeighted([{ value: 'a', weight: Number.MAX_VALUE }, { value: 'b', weight: Number.MAX_VALUE }]), RangeError);
});

test('v0.7 resilience & async hardening', async () => {
  // withTimeout must not emit UnhandledPromiseRejection when work rejects after timeout.
  await assert.rejects(
    () => withTimeout(() => new Promise((_, rej) => setTimeout(() => rej(new Error('late')), 25)), 5),
    (err) => err.code === 'resilience.timeout',
  );
  await sleep(35);

  await assert.rejects(() => retry(() => 1, { attempts: 0 }), RangeError);

  const tb = new TokenBucket({ capacity: 5, refillPerSec: 1, now: () => 0 });
  assert.throws(() => tb.tryTake(-1), RangeError);
  assert.equal(tb.waitTimeMs(10), Infinity);

  const cb = new CircuitBreaker({ failureThreshold: 1, resetTimeoutMs: 10, halfOpenSuccesses: 1, now: () => 0 });
  await assert.rejects(() => cb.execute(async () => { throw new Error('boom'); }));
  assert.equal(cb.state, 'open');

  const sem = new Semaphore(1);
  sem.release();
  sem.release();
  assert.equal(sem.available, 1);

  let throws = 0;
  const d = debounce(() => { throws += 1; throw new Error('sync'); }, 10, { leading: true, trailing: false });
  assert.throws(() => d(), /sync/);
  d.cancel();
  assert.throws(() => d(), /sync/);
  d.cancel();
  assert.equal(throws, 2);

  let clock = 0;
  let calls = 0;
  const t = throttle(() => { calls += 1; }, 100, { leading: true, trailing: false, now: () => clock });
  t();
  t();
  assert.equal(calls, 1);
  clock = 100;
  t();
  assert.equal(calls, 2);
});

test('v0.7 collections: RingDeque non-pow2 maxCapacity, LruTtlCache onEvict & NaN guard', () => {
  const dq = new RingDeque({ initialCapacity: 4, maxCapacity: 10, overflow: 'grow' });
  for (let i = 0; i < 10; i += 1) dq.push(i);
  assert.deepEqual(dq.toArray(), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.throws(() => dq.push(10), RangeError);
  assert.throws(() => new RingDeque({ initialCapacity: Infinity }), RangeError);

  assert.throws(() => new LruTtlCache({ maxSize: Number.NaN }), RangeError);
  const events = [];
  let t = 0;
  const cache = new LruTtlCache({ maxSize: 2, ttlMs: 10, now: () => t, onEvict: (k, v, r) => events.push([k, v, r]) });
  cache.set('a', 1);
  cache.set('b', 2);
  cache.set('c', 3); // evict 'a'
  t = 20;
  cache.prune(); // expire 'b', 'c'
  assert.deepEqual(events, [['a', 1, 'evict'], ['b', 2, 'expire'], ['c', 3, 'expire']]);

  const pool = new ObjectPool(() => ({}), { initialSize: 10, maxSize: 3 });
  assert.equal(pool.size, 3);
});

test('v0.7 graph: bfsBounded non-zero start, aStar NaN guard, scratch bounds', () => {
  const g = createGraph([
    { from: 'a', to: 'b' },
    { from: 'b', to: 'c' },
    { from: 'c', to: 'd' },
  ], { directed: true });
  const res = bfsBounded(g, 'b', 1);
  assert.deepEqual(res.visited.map((x) => [x.id, x.depth]), [['b', 0], ['c', 1]]);
  assert.equal(res.truncated, true);

  assert.throws(() => aStar(g, 'a', 'd', () => Number.NaN), RangeError);
  const smallGraph = createGraph([{ from: 'x', to: 'y' }]);
  const smallScratch = createPathScratch(smallGraph);
  assert.throws(() => shortestPath(g, 'a', 'd', { scratch: smallScratch }), RangeError);
});

test('v0.7 validate: __proto__, inherited props, discriminatedUnion, stateful regex', () => {
  const rec = v.record(v.number());
  const parsedRec = safeParse(rec, JSON.parse('{"__proto__":1,"a":2}'));
  assert.equal(parsedRec.ok, true);
  assert.equal(Object.hasOwn(parsedRec.value, '__proto__'), true);

  const du = v.discriminatedUnion('type', { a: v.object({ type: v.literal('a') }) });
  const badDu = safeParse(du, { type: 'toString' });
  assert.equal(badDu.ok, false);

  const re = /^[a-z]+$/g;
  const s = v.string({ pattern: re });
  assert.equal(safeParse(s, 'abc').ok, true);
  assert.equal(safeParse(s, 'abc').ok, true);
});

test('v0.7 codec: decodeSnapshot OOM/depth guards, cycles, applyPatch __proto__', () => {
  const base = {};
  const next = {};
  Object.defineProperty(next, '__proto__', { value: { pwned: true }, enumerable: true, configurable: true, writable: true });
  const patch = diffState(base, next);
  const applied = /** @type {Record<string, unknown>} */ (applyPatch(base, patch));
  assert.equal(Object.hasOwn(applied, '__proto__'), true);
  assert.equal(/** @type {any} */ (applied).pwned, undefined);

  const cyc = {};
  cyc.self = cyc;
  assert.throws(() => encodeSnapshot(cyc), TypeError);

  const hugeCount = new Uint8Array([0x5a, 0x43, 0x01, 0xff, 0xff, 0x07]);
  assert.throws(() => decodeSnapshot(hugeCount), RangeError);

  let deep = 1;
  for (let i = 0; i < 80; i += 1) deep = [deep];
  assert.throws(() => decodeSnapshot(encodeSnapshot(deep)), RangeError);
});

test('v0.7 search: drops score-0 docs, applies field.weight, atomic update()', () => {
  const idx = createSearchIndex();
  idx.add('titleMatch', [{ text: 'thanh van', weight: 10 }, { text: 'khac', weight: 1 }]);
  idx.add('bodyMatch', [{ text: 'khac', weight: 1 }, { text: 'thanh van', weight: 1 }]);
  assert.deepEqual(idx.search('zzzzz'), []);
  assert.equal(idx.search('thanh van')[0].id, 'titleMatch');
  assert.throws(() => idx.update('titleMatch', /** @type {any} */ (null)), TypeError);
  assert.equal(idx.search('thanh van')[0].id, 'titleMatch');
});

test('v0.7 table/ecs/spatial/geom/text/color/events/log fixes', () => {
  const tbl = createColumnTable({ v: 'f64' });
  tbl.appendBatch([{ v: 10 }, { v: Number.NaN }, { v: 2 }]);
  assert.deepEqual([...tbl.sortIndices('v')], [2, 0, 1]);
  assert.throws(() => tbl.virtualWindow(10, { scrollTop: 0, rowHeight: 0, viewportHeight: 100 }), RangeError);

  const sm = createStateMachine({ initial: 'idle', transitions: { idle: { go: 'run' } } });
  assert.equal(sm.send('toString').changed, false);
  assert.equal(sm.state, 'idle');

  const fs = createFixedStep({ stepMs: 16 });
  assert.deepEqual(fs.advance(Number.NaN, () => {}), { steps: 0, alpha: 0, accumulatorMs: 0 });

  const sh = createSpatialHash({ cellSize: 10, maxEntities: 64 });
  sh.insert(1, 5, 5, 0);
  sh.insert(2, 50, 50, 0);
  assert.throws(() => sh.nearest(0, 0, -5), RangeError);
  assert.equal(sh.nearest(48, 48, 10)?.id, 2);
  assert.equal(sh.nearest(48, 48)?.id, 2);
  const qt = createQuadtree({ x: 0, y: 0, width: 100, height: 100 });
  const keepOut = [99];
  assert.throws(() => qt.queryRadius(0, 0, -1, keepOut), RangeError);
  assert.deepEqual(keepOut, [99]);

  assert.equal(smoothstep(10, 0, 5), 0.5);
  assert.throws(() => createViewport({ worldWidth: 100, worldHeight: 100, zoom: 0 }), RangeError);
  const cam = createCamera2D({ mapWidth: 100, mapHeight: 100 });
  cam.focusWorld(80, 80);
  assert.equal(cam.step(Number.NaN), true);
  assert.equal(Number.isFinite(cam.state.x), true);

  assert.equal(formatBytes(0.5), '0.5 B');
  assert.equal(slugify('a b', { separator: '$$' }), 'a$$b');

  assert.equal(lerpRgba(0xffffffff, 0xffffffff, Number.NaN), 0xffffffff);
  assert.deepEqual(hslToRgb(Number.NaN, 1, 0.5), { r: 255, g: 0, b: 0 });

  const bus = createEventBus();
  let called = 0;
  bus.once('ev', () => {
    bus.clear('ev');
    bus.on('ev', () => { called += 1; });
  });
  bus.emit('ev');
  bus.emit('ev');
  assert.equal(called, 1);

  const sink = createMemorySink(4);
  const log = createLogger({ sink, fields: { apiKey: 'secret', level: 'error', ts: 999 }, now: () => 42 });
  log.info('ok');
  const rec = sink.entries()[0];
  assert.equal(rec.apiKey, '[REDACTED]');
  assert.equal(rec.level, 'info');
  assert.equal(rec.ts, 42);
  const errWithCause = Object.assign(new Error('outer', { cause: new Error('inner') }), { token: 't' });
  const red = /** @type {any} */ (redactObject(errWithCause));
  assert.equal(red.token, '[REDACTED]');
  assert.equal(red.cause.message, 'inner');
});

test('v0.7 lazy: cancel+re-enqueue, dispose on LRU/TTL, undefined cache hit', async () => {
  const ran = [];
  const p = createIdlePrefetcher({ concurrency: 1 });
  p.pause();
  p.enqueue('k', () => { ran.push('task1'); });
  p.cancel('k');
  p.enqueue('k', () => { ran.push('task2'); });
  p.start();
  await p.flush();
  assert.deepEqual(ran, ['task2']);

  let calls = 0;
  const disposed = [];
  const reg = createLazyRegistry({
    undef: () => { calls += 1; return undefined; },
    a: () => 'A',
    b: () => 'B',
  }, { maxCached: 2, dispose: (k, v) => disposed.push([k, v]) });
  assert.equal(await reg.load('undef'), undefined);
  assert.equal(await reg.load('undef'), undefined);
  assert.equal(calls, 1);
  await reg.load('a');
  await reg.load('b');
  assert.equal(disposed.length, 1);
  assert.equal(disposed[0][0], 'undef');

  const rl = createResourceLoader();
  let rlCalls = 0;
  assert.equal(await rl.load('u', async () => { rlCalls += 1; return undefined; }), undefined);
  assert.equal(await rl.load('u', async () => { rlCalls += 1; return undefined; }), undefined);
  assert.equal(rlCalls, 1);
});

test('v0.7 http: cookie CRLF, streaming readJsonBody 413, router backtracking, parseQuery, dedupeGet abort', async () => {
  assert.throws(() => serializeCookie('a', 'b', { domain: 'x.com\r\nSet-Cookie: y=1' }), RangeError);
  assert.throws(() => serializeCookie('a', 'b', { maxAge: Number.NaN }), RangeError);

  const req = new Request('https://example.test/upload', {
    method: 'POST',
    duplex: 'half',
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(64).fill(65));
        controller.enqueue(new Uint8Array(64).fill(65));
        controller.close();
      },
    }),
  });
  await assert.rejects(() => readJsonBody(req, { maxBytes: 80 }), (e) => e.status === 413);

  const router = createRouter()
    .get('/users/me/settings', () => 'settings')
    .get('/users/:id/posts', () => 'posts')
    .get('/items/:itemId/a', () => 'a')
    .get('/items/:otherId/b', () => 'b');
  const m1 = router.match('GET', '/users/me/posts');
  assert.equal(m1?.handler(), 'posts');
  assert.deepEqual(m1?.params, { id: 'me' });
  assert.deepEqual(router.match('GET', '/items/9/b')?.params, { otherId: '9' });

  const q = parseQuery('/path?__proto__=x&a=1&a=2#frag');
  assert.equal(Object.hasOwn(q, '__proto__'), true);
  assert.equal(q.__proto__, 'x');
  assert.deepEqual(q.a, ['1', '2']);

  const rPost = withEtag(new Request('https://example.test/x', { method: 'POST', headers: { 'If-None-Match': '*' } }), undefined);
  assert.equal(rPost.status, 200);

  let resolveFetch;
  const client = createJsonClient({
    dedupeGet: true,
    fetchImpl: () => new Promise((resolve) => { resolveFetch = resolve; }),
  });
  const ac = new AbortController();
  const p1 = client.get('https://example.test/item', { signal: ac.signal });
  const p2 = client.get('https://example.test/item');
  ac.abort(new Error('caller1 aborted'));
  await assert.rejects(() => p1, /caller1 aborted/);
  resolveFetch(new Response('{"ok":true}', { status: 200 }));
  assert.deepEqual(await p2, { ok: true });
});

test('v0.7 storage: web fallback on put, KV listComplete, IDB list/clear/close race, fallback failover, envelope guards', async () => {
  const ws = createWebStorageBackend({
    getItem: () => null,
    setItem: () => { throw new Error('SecurityError'); },
    removeItem: () => {},
  });
  await ws.put('k', 'v');
  assert.equal(ws.mode, 'memory');
  assert.equal(await ws.get('k'), 'v');

  const kv = createKvBackend({
    get: async () => null,
    put: async () => {},
    delete: async () => {},
    list: async ({ cursor }) => cursor ? { keys: [{ name: 'b' }], listComplete: true } : { keys: [{ name: 'a' }], listComplete: false, cursor: '2' },
    getWithMetadata: async () => ({ value: null, metadata: null }),
  });
  assert.deepEqual((await kv.listAll()).map((k) => k.name), ['a', 'b']);

  const storeMap = new Map([['p:2', '2'], ['p:1', '1'], ['q:1', 'x']]);
  const makeReq = (exec) => {
    const req = { result: undefined, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
    queueMicrotask(() => exec(req));
    return req;
  };
  const mockIdb = {
    open() {
      return makeReq((req) => {
        req.result = {
          objectStoreNames: { contains: () => true },
          createObjectStore() {},
          close() {},
          transaction() {
            const tx = { oncomplete: null, onerror: null, onabort: null, error: null };
            const done = () => queueMicrotask(() => tx.oncomplete?.());
            tx.objectStore = () => ({
              getAllKeys: () => makeReq((r) => { r.result = [...storeMap.keys()]; r.onsuccess?.(); done(); }),
              clear: () => makeReq((r) => { storeMap.clear(); r.result = undefined; r.onsuccess?.(); done(); }),
            });
            return tx;
          },
        };
        req.onsuccess?.();
      });
    },
  };
  const idb = createIndexedDbBackend({ indexedDB: mockIdb });
  assert.deepEqual((await idb.listAll('p:')).map((k) => k.name), ['p:1', 'p:2']);
  await idb.clear();
  assert.deepEqual(await idb.listAll(), []);
  const freshIdb = createIndexedDbBackend({ indexedDB: mockIdb });
  const pendingReady = freshIdb.ready();
  freshIdb.close();
  await assert.rejects(() => pendingReady, /cancelled/);

  const mem = createMemoryBackend();
  const flaky = {
    mode: 'flaky',
    async get() { throw new Error('boom'); },
    async put() {},
    async delete() {},
  };
  const fb = createFallbackBackend([flaky, mem]);
  await mem.put('x', 'ok');
  assert.equal(await fb.get('x'), 'ok');
  assert.equal(fb.mode, 'memory');

  const env = writeEnvelope({ a: 1 }, { format: 'test', version: 2, extra: { format: 'evil', version: 99, tag: 'ok' } });
  assert.equal(env.format, 'test');
  assert.equal(env.version, 2);
  assert.equal(env.tag, 'ok');
  assert.throws(() => readEnvelope({ format: 'test', version: '2', state: {} }, { format: 'test', targetVersion: 2 }), (e) => e.code === 'storage.unsupported_version');

  let writes = 0;
  const counted = {
    mode: 'mem',
    async get(k) { return mem.get(k); },
    async put(k, v) { writes += 1; return mem.put(k, v); },
    async delete(k) { return mem.delete(k); },
  };
  const ds = createDocumentStore({
    backend: counted,
    prefix: 'c',
    timestampField: 'ts',
    coalesceMs: 1000,
    summaryEqual: (a, b) => a.v === b.v,
  });
  await ds.put('1', { ok: 1 }, { id: '1', v: 1, ts: 1000 });
  const before = writes;
  await ds.put('1', { ok: 2 }, { id: '1', v: 1, ts: 1500 });
  assert.equal(writes - before, 1); // only doc write, index write coalesced
});
