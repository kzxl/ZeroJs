import test from 'node:test';
import assert from 'node:assert/strict';
import { createGraph, shortestPath, bfsBounded, hasCycle } from '../src/graph/index.js';
import { RingDeque, LruTtlCache } from '../src/collections/index.js';

test('Dijkstra deterministic tie, filters, costs and edge results', () => {
  const g = createGraph([{ from: 's', to: 'b', weight: 1 }, { from: 's', to: 'a', weight: 1 }, { from: 'a', to: 't', weight: 1 }, { from: 'b', to: 't', weight: 1 }], { directed: true });
  assert.deepEqual(shortestPath(g, 's', 't').path, ['s', 'a', 't']);
  assert.equal(shortestPath(g, 's', 't', { edgeFilter: e => e.to !== 'a' }).cost, 2);
  assert.deepEqual(shortestPath(g, 's', 't', { edgeFilter: e => e.to !== 'a' }).path, ['s', 'b', 't']);
  assert.equal(shortestPath(g, 's', 't', { edgeCost: e => e.to === 'b' ? Infinity : e.weight }).path.at(-1), 't');
  assert.equal(shortestPath(g, 'missing', 't').found, false);
  assert.equal(shortestPath(g, 's', 's').cost, 0);
  assert.equal(shortestPath(createGraph([{ from: 1, to: 2 }], { directed: true }), 1, 2).edges.length, 1);
});
test('Dijkstra rejects negative weights and finite negative custom costs', () => {
  assert.throws(() => shortestPath(createGraph([{ from: 1, to: 2, weight: -1 }], { directed: true }), 1, 2), RangeError);
  const g = createGraph([{ from: 1, to: 2 }], { directed: true });
  assert.throws(() => shortestPath(g, 1, 2, { edgeCost: () => -2 }), RangeError);
});
test('iterative graph walks handle long chains and bounded BFS order', () => {
  const edges = Array.from({ length: 12000 }, (_, i) => ({ from: i, to: i + 1 }));
  const g = createGraph(edges, { directed: true }); assert.equal(shortestPath(g, 0, 12000).path.length, 12001); assert.equal(hasCycle(g), false);
  const small = createGraph([{ from: 'a', to: 'b' }, { from: 'a', to: 'c' }, { from: 'b', to: 'd' }]);
  assert.deepEqual(bfsBounded(small, 'a', 1).visited.map(x => x.id), ['a', 'b', 'c']);
  assert.equal(bfsBounded(small, 'a', 1).truncated, true);
  assert.deepEqual(bfsBounded(small, 'a', Infinity, { maxNodes: 2 }).visited.map(x => x.id), ['a', 'b']);
  assert.equal(bfsBounded(small, 'a', Infinity, { maxNodes: 2 }).truncated, true);
  assert.deepEqual(bfsBounded(small, 'no').visited, []);
});
test('cycle detection covers directed, undirected, self and parallel edges', () => {
  assert.equal(hasCycle(createGraph([{ from: 1, to: 2 }, { from: 2, to: 3 }])), false);
  assert.equal(hasCycle(createGraph([{ from: 1, to: 1 }])), true);
  assert.equal(hasCycle(createGraph([{ from: 1, to: 2 }, { from: 1, to: 2 }])), true);
  assert.equal(hasCycle(createGraph([{ from: 1, to: 2 }, { from: 2, to: 3 }, { from: 3, to: 1 }], { directed: true })), true);
  assert.equal(hasCycle(createGraph([{ from: 1, to: 2 }, { from: 2, to: 1 }], { directed: true })), true);
});
test('RingDeque wraps, grows, drops oldest, throws, and supports both ends', () => {
  const q = new RingDeque({ initialCapacity: 2 }); q.push(1); q.push(2); assert.equal(q.shift(), 1); q.push(3); q.push(4); assert.deepEqual([...q], [2, 3, 4]); assert.equal(q.capacity, 4); q.pushFront(1); assert.equal(q.pop(), 4); assert.deepEqual(q.toArray(), [1, 2, 3]); q.clear(); assert.equal(q.isEmpty, true);
  const drop = new RingDeque({ initialCapacity: 2, maxCapacity: 2, overflow: 'drop-oldest' }); drop.push(1); drop.push(2); drop.push(3); assert.deepEqual(drop.toArray(), [2, 3]);
  const throwing = new RingDeque({ initialCapacity: 1, maxCapacity: 1, overflow: 'throw' }); throwing.push('x'); assert.throws(() => throwing.push('y'), RangeError);
});
test('LruTtlCache evicts LRU and expires against a fake clock', () => {
  let now = 100; const cache = new LruTtlCache({ maxSize: 2, ttlMs: 10, now: () => now });
  cache.set('a', 1); cache.set('b', 2); assert.equal(cache.get('a'), 1); cache.set('c', 3); assert.equal(cache.has('b'), false); assert.equal(cache.stats().evictions, 1);
  now = 111; assert.equal(cache.get('a'), undefined); assert.equal(cache.has('c'), false); assert.equal(cache.prune(), 0); assert.deepEqual(cache.stats(), { hits: 1, misses: 1, evictions: 1, expirations: 2, size: 0 });
  cache.set('forever', 4, 0); assert.equal(cache.get('forever'), 4); cache.clear(); assert.equal(cache.stats().hits, 2);
});
