import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeVirtualWindow,
  createIdlePrefetcher,
  createLazy,
  createLazyRegistry,
  createResourceLoader,
} from '../src/lazy/index.js';

test('createLazy deduplicates concurrent loads, retries on error, and disposes on reset', async () => {
  let calls = 0;
  let disposed = [];
  let shouldFail = true;

  const cell = createLazy(async () => {
    calls += 1;
    await Promise.resolve();
    if (shouldFail) throw new Error('transient');
    return { id: calls };
  }, {
    dispose: (v) => disposed.push(v.id),
  });

  assert.equal(cell.isLoaded(), false);
  assert.equal(cell.peek(), undefined);

  await assert.rejects(() => cell.get(), /transient/);
  assert.equal(cell.isLoaded(), false);
  assert.equal(cell.isPending(), false);

  shouldFail = false;
  const [a, b] = await Promise.all([cell.get(), cell.get()]);
  assert.equal(a, b);
  assert.equal(calls, 2);
  assert.equal(cell.isLoaded(), true);
  assert.equal(cell.peek(), a);

  cell.reset();
  assert.deepEqual(disposed, [2]);
  assert.equal(cell.isLoaded(), false);

  const c = await cell.get();
  assert.equal(c.id, 3);
});

test('createLazyRegistry enforces SingleFlight, concurrency limit, and LRU eviction', async () => {
  let active = 0;
  let maxActive = 0;
  let loadCounts = { a: 0, b: 0, c: 0 };

  const makeLoader = (k) => async () => {
    loadCounts[k] += 1;
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise((r) => setTimeout(r, 8));
    active -= 1;
    return `mod:${k}:${loadCounts[k]}`;
  };

  const reg = createLazyRegistry({
    a: makeLoader('a'),
    b: makeLoader('b'),
    c: makeLoader('c'),
  }, { maxConcurrency: 2, maxCached: 2 });

  const [a1, a2, b1, c1] = await Promise.all([
    reg.load('a'),
    reg.load('a'),
    reg.load('b'),
    reg.load('c'),
  ]);
  assert.equal(a1, 'mod:a:1');
  assert.equal(a2, 'mod:a:1');
  assert.equal(b1, 'mod:b:1');
  assert.equal(c1, 'mod:c:1');
  assert.equal(loadCounts.a, 1);
  assert.ok(maxActive <= 2, `maxActive=${maxActive}`);

  // maxCached=2 evicted oldest ('a')
  assert.equal(reg.isLoaded('a'), false);
  assert.equal(reg.isLoaded('b'), true);
  assert.equal(reg.isLoaded('c'), true);
  assert.equal(reg.stats().loaded, 2);
});

test('createIdlePrefetcher runs highest priority first, supports pause/cancel/flush', async () => {
  const order = [];
  const prefetcher = createIdlePrefetcher({ concurrency: 1 });
  prefetcher.pause();
  prefetcher.enqueue('low', () => { order.push('low'); }, { priority: 1 });
  prefetcher.enqueue('high', () => { order.push('high'); }, { priority: 10 });
  prefetcher.enqueue('mid', () => { order.push('mid'); }, { priority: 5 });
  prefetcher.cancel('mid');
  assert.equal(prefetcher.enqueue('low', () => { order.push('dup'); }, { priority: 99 }), false);

  prefetcher.start();
  await prefetcher.flush();

  assert.deepEqual(order, ['high', 'low']);
  assert.equal(prefetcher.stats().completed, 2);
});

test('createResourceLoader deduplicates, caches with TTL, and honors AbortSignal', async () => {
  let now = 1000;
  let fetches = 0;
  const loader = createResourceLoader({ maxSize: 4, ttlMs: 500, now: () => now });

  const [v1, v2] = await Promise.all([
    loader.load('img:1', async () => { fetches += 1; return 'bitmap1'; }),
    loader.load('img:1', async () => { fetches += 1; return 'bitmap1'; }),
  ]);
  assert.equal(v1, 'bitmap1');
  assert.equal(v2, 'bitmap1');
  assert.equal(fetches, 1);

  now += 600; // expired
  const v3 = await loader.load('img:1', async () => { fetches += 1; return 'bitmap1_v2'; });
  assert.equal(v3, 'bitmap1_v2');
  assert.equal(fetches, 2);

  const ac = new AbortController();
  ac.abort(new Error('cancelled'));
  await assert.rejects(() => loader.load('img:2', async () => 'x', { signal: ac.signal }), /cancelled/);
});

test('computeVirtualWindow calculates exact overscanned slice', () => {
  assert.deepEqual(
    computeVirtualWindow({ total: 100, itemHeight: 40, scrollTop: 400, viewportHeight: 200, overscan: 2 }),
    { start: 8, end: 18, offsetTop: 320, totalHeight: 4000, visibleCount: 10 }
  );
  assert.deepEqual(
    computeVirtualWindow({ total: 0, itemHeight: 40, scrollTop: 0, viewportHeight: 200 }),
    { start: 0, end: 0, offsetTop: 0, totalHeight: 0, visibleCount: 0 }
  );
});
