import test from 'node:test';
import assert from 'node:assert/strict';
import {
  vec2, dist2, dist, lerp, invLerp, clamp01, smoothstep,
  rectContains, rectIntersects, expandRect, createViewport, catmullRomSvgPath,
  worldToIso, isoToWorld, isoDepthKey, isoTileBounds,
} from '../src/geom/index.js';

test('vec2, distance, interpolation, and easing helpers', () => {
  assert.deepEqual(vec2(3, 4), { x: 3, y: 4 });
  assert.equal(dist2(0, 0, 3, 4), 25);
  assert.equal(dist(0, 0, 3, 4), 5);
  assert.equal(lerp(2, 10, 0.25), 4);
  assert.equal(invLerp(2, 10, 4), 0.25);
  assert.equal(invLerp(5, 5, 9), 0);
  assert.equal(clamp01(-2), 0);
  assert.equal(clamp01(0.4), 0.4);
  assert.equal(clamp01(3), 1);
  assert.equal(smoothstep(2, 6, 1), 0);
  assert.equal(smoothstep(2, 6, 7), 1);
  assert.equal(smoothstep(2, 6, 4), 0.5);
});

test('rectangle containment, intersection, and expansion', () => {
  const rect = { x: 2, y: 3, width: 4, height: 5 };
  assert.equal(rectContains(rect, 2, 3), true);
  assert.equal(rectContains(rect, 6, 8), true);
  assert.equal(rectContains(rect, 6.01, 8), false);
  assert.equal(rectIntersects(rect, { x: 5, y: 7, width: 2, height: 2 }), true);
  assert.equal(rectIntersects(rect, { x: 6, y: 3, width: 1, height: 1 }), false);
  assert.deepEqual(expandRect(rect, 2), { x: 0, y: 1, width: 8, height: 9 });
});

test('viewport coordinates, cursor anchored zoom, and culling', () => {
  const viewport = createViewport({ worldWidth: 1000, worldHeight: 800, x: 10, y: 20 });
  const screen = viewport.worldToScreen(30, 40);
  assert.deepEqual(screen, { x: 40, y: 60 });
  assert.deepEqual(viewport.screenToWorld(screen.x, screen.y), { x: 30, y: 40 });
  assert.deepEqual(viewport.panBy(5, -3), {
    x: 15, y: 17, zoom: 1, worldWidth: 1000, worldHeight: 800,
  });
  const before = viewport.screenToWorld(100, 90);
  assert.equal(viewport.zoomAt(2, 100, 90).zoom, 2);
  assert.deepEqual(viewport.screenToWorld(100, 90), before);
  assert.equal(viewport.zoomAt(100, 0, 0).zoom, 4);
  assert.equal(viewport.zoomAt(0.01, 0, 0).zoom, 0.25);
  const cullingViewport = createViewport({ worldWidth: 1000, worldHeight: 800 });
  assert.deepEqual(cullingViewport.visibleBounds(100, 80, 2), {
    x: -2, y: -2, width: 104, height: 84,
  });
  assert.equal(cullingViewport.isRectVisible({ x: 0, y: 0, width: 10, height: 10 }, 100, 80), true);
  assert.equal(cullingViewport.isRectVisible({ x: 500, y: 500, width: 10, height: 10 }, 100, 80), false);
});

test('Catmull-Rom SVG path handles empty, singleton, pair, and four points', () => {
  assert.equal(catmullRomSvgPath([]), '');
  assert.equal(catmullRomSvgPath([{ x: 1, y: 2 }]), '');
  assert.equal(catmullRomSvgPath([{ x: 0, y: 0 }, { x: 6, y: 12 }]), 'M 0.0 0.0 L 6.0 12.0');
  assert.equal(
    catmullRomSvgPath([{ x: 0, y: 0 }, { x: 6, y: 12 }, { x: 12, y: 0 }, { x: 18, y: 12 }]),
    'M 0.0 0.0 C 1.0 2.0 4.0 12.0 6.0 12.0 C 8.0 12.0 10.0 0.0 12.0 0.0 C 14.0 0.0 17.0 10.0 18.0 12.0',
  );
});

test('isometric projection round trip, depth key, and tile bounds', () => {
  for (const [wx, wy] of [[0, 0], [3, 5], [-4, 7.5], [12, -3]]) {
    const iso = worldToIso(wx, wy, 64, 32);
    const back = isoToWorld(iso.x, iso.y, 64, 32);
    assert.ok(Math.abs(back.x - wx) < 1e-9);
    assert.ok(Math.abs(back.y - wy) < 1e-9);
  }
  assert.ok(isoDepthKey(2, 3, 0) < isoDepthKey(2, 4, 0));
  assert.ok(isoDepthKey(2, 3, 0) < isoDepthKey(2, 3, 1));
  assert.deepEqual(isoTileBounds(0, 0, 64, 32), { x: -32, y: -16, width: 64, height: 32 });
  assert.throws(() => worldToIso(1, 1, 0, 32), RangeError);
  assert.throws(() => isoToWorld(1, 1, 64, -1), RangeError);
});
