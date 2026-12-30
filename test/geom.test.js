import test from 'node:test';
import assert from 'node:assert/strict';
import {
  vec2, dist2, dist, lerp, invLerp, clamp01, smoothstep,
  rectContains, rectIntersects, expandRect, createViewport, createCamera2D, sampleCatmullRom, catmullRomSvgPath,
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

test('createCamera2D handles look-at projection, clamping, zoomAt, fitView, focusWorld, and step easing', () => {
  const cam = createCamera2D({ mapWidth: 2800, mapHeight: 1880, viewWidth: 1280, viewHeight: 720, zoom: 1, padRatio: 0.25 });
  const scr = cam.worldToScreen(1400, 940);
  assert.deepEqual(scr, { sx: 640, sy: 360 });
  const wrd = cam.screenToWorld(scr.sx, scr.sy);
  assert.ok(Math.abs(wrd.wx - 1400) < 1e-9 && Math.abs(wrd.wy - 940) < 1e-9);

  // Cursor-anchored zoom keeps world point under cursor fixed
  const before = cam.screenToWorld(300, 200, 40, -10);
  cam.zoomAt(300, 200, 1.5, { instant: true, shiftX: 40, shiftY: -10 });
  const after = cam.screenToWorld(300, 200, 40, -10);
  assert.ok(Math.abs(after.wx - before.wx) < 1e-6 && Math.abs(after.wy - before.wy) < 1e-6);

  // Clamp enforces pad bounds
  cam.panBy(-100_000, 100_000);
  assert.equal(cam.state.x, 2800 * 1.25);
  assert.equal(cam.state.y, -1880 * 0.25);

  // fitView and animated step
  cam.fitView({ availW: 1000, availH: 600, margin: 0.96, instant: true });
  assert.equal(cam.state.x, 1400);
  assert.equal(cam.state.y, 940);
  cam.focusWorld(2000, 1200, 1.2);
  assert.equal(cam.step(0.016, false), true);
  assert.ok(cam.state.x > 1400 && cam.state.x < 2000);
  assert.equal(cam.step(0.016, true), false);
  assert.equal(cam.state.x, 2000);
  assert.equal(cam.state.zoom, 1.2);
});

test('sampleCatmullRom preserves tuple/object shapes and endpoints', () => {
  assert.deepEqual(sampleCatmullRom([]), []);
  assert.deepEqual(sampleCatmullRom([[5, 6]]), [[5, 6]]);
  const tuples = sampleCatmullRom([[0, 0], [10, 20], [20, 0]], 4);
  assert.equal(tuples.length, 9);
  assert.deepEqual(tuples[0], [0, 0]);
  assert.deepEqual(tuples[8], [20, 0]);
  const objs = sampleCatmullRom([{ x: 0, y: 0 }, { x: 10, y: 20 }, { x: 20, y: 0 }], 4);
  assert.equal(objs.length, 9);
  assert.deepEqual(objs[0], { x: 0, y: 0 });
  assert.deepEqual(objs[8], { x: 20, y: 0 });
});
