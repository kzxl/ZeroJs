import test from 'node:test';
import assert from 'node:assert/strict';
import { BinaryHeap, BitSet, ObjectPool } from '../src/collections/index.js';

test('BinaryHeap keeps comparator order and heapifies iterables', () => {
  const heap = BinaryHeap.from([5, 1, 4, 2, 3]);
  assert.deepEqual(Array.from({ length: 5 }, () => heap.pop()), [1, 2, 3, 4, 5]);
  heap.push(2); heap.push(1); assert.equal(heap.peek(), 1); heap.clear(); assert.equal(heap.isEmpty, true);
});

test('BitSet bounds, count, first bit, clone and bitwise operations', () => {
  const bits = new BitSet(65); bits.set(64).set(2).toggle(2);
  assert.equal(bits.count(), 1); assert.equal(bits.firstSetBit(), 64);
  assert.equal(bits.clone().has(64), true); assert.equal(bits.andInPlace(new BitSet(65)).count(), 0);
  assert.throws(() => bits.set(65), RangeError);
});

test('ObjectPool resets released values and tracks reuse and drops', () => {
  let next = 0; const pool = new ObjectPool(() => ({ id: ++next }), { reset: x => { x.id = 0; }, maxSize: 1 });
  const item = pool.acquire(); pool.release(item); assert.equal(pool.acquire().id, 0); pool.release(item); pool.release({ id: 9 });
  assert.deepEqual(pool.stats(), { pooled: 1, maxSize: 1, created: 1, reused: 1, dropped: 1 });
});
