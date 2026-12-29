import test from 'node:test';
import assert from 'node:assert/strict';
import { createSpatialHash, createQuadtree } from '../src/spatial/index.js';

test('spatial hash handles negative cells, wide radii, update and remove', () => {
  const hash = createSpatialHash({ cellSize: 10 });
  hash.insert(1, -12, -2, 15);
  hash.insert(2, 20, 20);
  assert.deepEqual(hash.queryRadius(-12, -2, 0), [1]);
  assert.deepEqual(hash.queryRect(-30, -20, 4, 12), [1]);
  hash.update(1, 40, 40, 1);
  assert.deepEqual(hash.queryRadius(-12, -2, 0), []);
  assert.deepEqual(hash.nearest(39, 40), { id: 1, dist2: 1 });
  assert.equal(hash.remove(1), true);
  assert.equal(hash.remove(1), false);
  assert.equal(hash.count, 1);
});

test('spatial hash queries match brute force and nearest respects range', () => {
  const hash = createSpatialHash({ cellSize: 7, tableSize: 13 });
  const items = [];
  for (let id = 0; id < 80; id += 1) {
    const item = { id, x: ((id * 37) % 91) - 45, y: ((id * 19) % 83) - 41, r: id % 5 };
    items.push(item);
    hash.insert(item.id, item.x, item.y, item.r);
  }
  for (const [cx, cy, radius] of [[-11, 8, 13], [0, 0, 0], [30, -20, 22]]) {
    const expected = items
      .filter((p) => (p.x - cx) ** 2 + (p.y - cy) ** 2 <= (radius + p.r) ** 2)
      .map((p) => p.id)
      .sort((a, b) => a - b);
    assert.deepEqual([...hash.queryRadius(cx, cy, radius)].sort((a, b) => a - b), expected);
    const nearest = [...items]
      .map((p) => ({ id: p.id, dist2: (p.x - cx) ** 2 + (p.y - cy) ** 2 }))
      .sort((a, b) => a.dist2 - b.dist2)[0];
    assert.deepEqual(hash.nearest(cx, cy, Math.sqrt(nearest.dist2)), nearest);
  }
});

test('quadtree subdivides and culls rectangle and circle queries', () => {
  const tree = createQuadtree({ x: 0, y: 0, width: 100, height: 100, maxPerNode: 1, maxDepth: 5 });
  for (let id = 0; id < 16; id += 1) {
    assert.equal(tree.insert(id, (id % 4) * 20 + 5, Math.floor(id / 4) * 20 + 5), true);
  }
  assert.equal(tree.insert(99, 110, 110), false);
  assert.deepEqual(tree.queryRect({ x: 0, y: 0, width: 25, height: 25 }).sort((a, b) => a - b), [0, 1, 4, 5]);
  assert.deepEqual(tree.queryRadius(5, 5, 1), [0]);
  assert.equal(tree.count, 16);
  tree.clear();
  assert.equal(tree.count, 0);
});
