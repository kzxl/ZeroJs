import test from 'node:test';
import assert from 'node:assert/strict';
import { createSearchIndex } from '../src/search/index.js';

test('search ignores Vietnamese diacritics and intersects tokens', () => {
  const index = createSearchIndex(); index.add(1, 'Đường phố Hồ Chí Minh'); index.add(2, 'Đường phố Hà Nội'); index.add(3, 'Hồ Chí Minh');
  assert.deepEqual(index.search('duong pho').map((item) => item.id), [1, 2]);
  assert.deepEqual(index.search('ho chi minh').map((item) => item.id), [3, 1]);
});
test('update, remove, and slot reuse preserve results', () => {
  const index = createSearchIndex({ maxDocs: 2 }); index.add('a', 'old'); index.add('b', 'other');
  assert.equal(index.remove('a'), true); index.add('c', 'fresh'); index.update('b', 'updated');
  assert.equal(index.size, 2); assert.deepEqual(index.search('fresh').map((item) => item.id), ['c']);
});
test('fuzzy fallback scores live docs and ties sort by id', () => {
  const index = createSearchIndex(); index.add(10, 'foobar'); index.add(2, 'foobar'); index.add('a', 'foobar');
  assert.deepEqual(index.search('foobaz', { fuzzyFallback: true }).map((item) => item.id), [2, 10, 'a']);
  assert.deepEqual(index.search('zzzz', { fuzzyFallback: false }), []);
});
