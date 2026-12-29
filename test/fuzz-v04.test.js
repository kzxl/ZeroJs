import test from 'node:test';
import assert from 'node:assert/strict';
import { createMulberry32 } from '../src/rng/index.js';
import { createSpatialHash, createQuadtree } from '../src/spatial/index.js';
import { encodeSnapshot, decodeSnapshot, diffState, applyPatch, encodePatch, decodePatch } from '../src/codec/index.js';
import { hashCanonical, hashCanonical32, fnv1a32, fnv1a64Hex, stableStringify } from '../src/hash/index.js';
import { createGraph, createPathScratch, shortestPath, aStar } from '../src/graph/index.js';
import { createSearchIndex } from '../src/search/index.js';
import { createColumnTable } from '../src/table/index.js';
import { rgbaToAbgr, abgrToRgba, packRgba, parseHexColor, toHexColor, blendOver } from '../src/color/index.js';

const rng = createMulberry32(20261229);

function randFloat(min, max) {
  return min + rng.next() * (max - min);
}

function makeCitySnapshot(count) {
  const cities = new Array(count);
  for (let i = 0; i < count; i += 1) {
    cities[i] = {
      id: `city-${i}`,
      region: i % 3 === 0 ? 'north' : i % 3 === 1 ? 'central' : 'south',
      population: rng.nextInt(50_000, 9_000_000),
      inventoryRice: rng.nextInt(0, 50_000),
      priceIndex: Number(randFloat(0.75, 1.85).toFixed(3)),
      active: (i & 1) === 0,
    };
  }
  return { version: 4, day: rng.nextInt(1, 3600), cities };
}

function makeRandomValue(depth) {
  if (depth <= 0) {
    const pick = rng.nextInt(0, 6);
    if (pick === 0) return null;
    if (pick === 1) return rng.next() > 0.5;
    if (pick === 2) return rng.nextInt(-5000, 5000);
    if (pick === 3) return Number(randFloat(-100, 100).toFixed(2));
    if (pick === 4) return `v_${rng.nextInt(0, 12)}_việt_"q"\\`;
    if (pick === 5) return undefined;
    return BigInt(rng.nextInt(0, 100_000));
  }
  const kind = rng.nextInt(0, 2);
  if (kind === 0) {
    const len = rng.nextInt(0, 5);
    const arr = new Array(len);
    for (let i = 0; i < len; i += 1) arr[i] = makeRandomValue(depth - 1);
    return arr;
  }
  const keys = ['z', 'a', 'm', 'k', 'đường', 'giá'];
  /** @type {Record<string, unknown>} */
  const obj = {};
  const count = rng.nextInt(0, keys.length);
  for (let i = 0; i < count; i += 1) {
    obj[keys[rng.nextInt(0, keys.length - 1)]] = makeRandomValue(depth - 1);
  }
  return obj;
}

test('fuzz: SpatialHash matches brute force across 500 entities and 100 queries', () => {
  const hash = createSpatialHash({ cellSize: 25, maxEntities: 600, tableSize: 1024 });
  const items = [];
  for (let id = 1; id <= 500; id += 1) {
    const item = { id, x: randFloat(-500, 500), y: randFloat(-500, 500), r: randFloat(0, 18) };
    items.push(item);
    hash.insert(item.id, item.x, item.y, item.r);
  }
  const out = [];
  for (let q = 0; q < 50; q += 1) {
    const cx = randFloat(-520, 520);
    const cy = randFloat(-520, 520);
    const rad = randFloat(0, 90);
    const got = [...hash.queryRadius(cx, cy, rad, out)].sort((a, b) => a - b);
    const exp = items
      .filter((p) => (p.x - cx) ** 2 + (p.y - cy) ** 2 <= (rad + p.r) ** 2)
      .map((p) => p.id)
      .sort((a, b) => a - b);
    assert.deepEqual(got, exp);
  }
  for (let q = 0; q < 50; q += 1) {
    const minX = randFloat(-500, 300);
    const minY = randFloat(-500, 300);
    const maxX = minX + randFloat(10, 200);
    const maxY = minY + randFloat(10, 200);
    const got = [...hash.queryRect(minX, minY, maxX, maxY, out)].sort((a, b) => a - b);
    const exp = items
      .filter((p) => p.x + p.r >= minX && p.x - p.r <= maxX && p.y + p.r >= minY && p.y - p.r <= maxY)
      .map((p) => p.id)
      .sort((a, b) => a - b);
    assert.deepEqual(got, exp);
  }
});

test('fuzz: Quadtree matches brute force across 500 points and 50 rect/radius queries', () => {
  const tree = createQuadtree({ x: -500, y: -500, width: 1000, height: 1000, maxPerNode: 6, maxDepth: 8 });
  const pts = [];
  for (let id = 1; id <= 500; id += 1) {
    const p = { id, x: randFloat(-500, 500), y: randFloat(-500, 500) };
    pts.push(p);
    assert.equal(tree.insert(p.id, p.x, p.y), true);
  }
  const out = [];
  for (let q = 0; q < 25; q += 1) {
    const rect = {
      x: randFloat(-500, 300),
      y: randFloat(-500, 300),
      width: randFloat(10, 250),
      height: randFloat(10, 250),
    };
    const got = [...tree.queryRect(rect, out)].sort((a, b) => a - b);
    const exp = pts
      .filter((p) => p.x >= rect.x && p.x <= rect.x + rect.width && p.y >= rect.y && p.y <= rect.y + rect.height)
      .map((p) => p.id)
      .sort((a, b) => a - b);
    assert.deepEqual(got, exp);
  }
  for (let q = 0; q < 25; q += 1) {
    const cx = randFloat(-500, 500);
    const cy = randFloat(-500, 500);
    const rad = randFloat(0, 120);
    const got = [...tree.queryRadius(cx, cy, rad, out)].sort((a, b) => a - b);
    const exp = pts
      .filter((p) => (p.x - cx) ** 2 + (p.y - cy) ** 2 <= rad * rad)
      .map((p) => p.id)
      .sort((a, b) => a - b);
    assert.deepEqual(got, exp);
  }
});

test('fuzz: codec snapshot round-trips, patch cycles, and beats JSON size on 36-city save', () => {
  const utf8 = new TextEncoder();
  const citySave = makeCitySnapshot(36);
  const encoded = encodeSnapshot(citySave);
  const jsonBytes = utf8.encode(JSON.stringify(citySave));
  assert.ok(encoded.length < jsonBytes.length, `expected ${encoded.length} < ${jsonBytes.length}`);
  assert.deepEqual(decodeSnapshot(encoded), citySave);

  for (let i = 0; i < 200; i += 1) {
    const val = makeRandomValue(3);
    // Avoid bigint for codec (not in codec tag spec).
    const clean = JSON.parse(JSON.stringify(val === undefined ? null : val, (_, v) => typeof v === 'bigint' ? Number(v) : v));
    assert.deepEqual(decodeSnapshot(encodeSnapshot(clean)), clean);
  }

  for (let i = 0; i < 100; i += 1) {
    const base = makeCitySnapshot(8);
    const next = structuredClone(base);
    next.day += rng.nextInt(1, 5);
    const idx = rng.nextInt(0, next.cities.length - 1);
    next.cities[idx].inventoryRice = rng.nextInt(0, 50_000);
    if (rng.next() > 0.5) next.event = `ev-${i}`;
    const patch = diffState(base, next);
    const wirePatch = decodePatch(encodePatch(patch));
    assert.deepEqual(applyPatch(base, wirePatch), next);
  }
});

test('fuzz: streaming hashCanonical & hashCanonical32 match stableStringify on 200 nested values', () => {
  for (let i = 0; i < 200; i += 1) {
    const val = makeRandomValue(3);
    const json = stableStringify(val);
    assert.equal(hashCanonical(val), fnv1a64Hex(json));
    assert.equal(hashCanonical32(val), fnv1a32(json));
  }
});

test('fuzz: graph createPathScratch matches fresh shortestPath/aStar on 100 queries', () => {
  const edges = [];
  for (let i = 1; i <= 40; i += 1) {
    edges.push({ from: i, to: (i % 40) + 1, weight: rng.nextInt(1, 10) });
  }
  for (let i = 0; i < 90; i += 1) {
    const u = rng.nextInt(1, 40);
    const v = rng.nextInt(1, 40);
    if (u !== v) edges.push({ from: u, to: v, weight: rng.nextInt(1, 15) });
  }
  const graph = createGraph(edges, { directed: false });
  const scratch = createPathScratch(graph);
  for (let i = 0; i < 100; i += 1) {
    const s = rng.nextInt(1, 40);
    const t = rng.nextInt(1, 40);
    const a = shortestPath(graph, s, t);
    const b = shortestPath(graph, s, t, { scratch });
    assert.equal(b.found, a.found);
    assert.equal(b.cost, a.cost);
    assert.deepEqual(b.path, a.path);
    const c = aStar(graph, s, t, () => 0, { scratch });
    assert.equal(c.cost, a.cost);
  }
});

test('fuzz: search index achieves 100% exact-token recall on 500 Vietnamese docs', () => {
  const words = ['Hà Nội', 'Đà Nẵng', 'Hồ Chí Minh', 'Cần Thơ', 'Hải Phòng', 'Huế', 'lúa gạo', 'vận chuyển', 'thương nhân', 'kho hàng', 'giá cả', 'mùa vụ'];
  const index = createSearchIndex({ maxDocs: 600 });
  /** @type {Map<number, Set<string>>} */
  const tokenDocs = new Map();
  for (let id = 0; id < 500; id += 1) {
    const a = words[rng.nextInt(0, words.length - 1)];
    const b = words[rng.nextInt(0, words.length - 1)];
    const c = `ma${id}`;
    index.add(id, `${a} ${b} ${c}`);
    if (!tokenDocs.has(id)) tokenDocs.set(id, new Set());
    tokenDocs.get(id).add(c);
  }
  for (let q = 0; q < 50; q += 1) {
    const target = rng.nextInt(0, 499);
    const res = index.search(`ma${target}`, { limit: 10, fuzzyFallback: false });
    assert.ok(res.some((r) => r.id === target), `missing exact doc ma${target}`);
  }
});

test('fuzz: table sortIndices matches Array.sort with deterministic tie-break on 2000 rows', () => {
  const n = 2000;
  const table = createColumnTable({ id: 'i32', score: 'i32', label: 'string' }, 128);
  const rows = new Array(n);
  for (let i = 0; i < n; i += 1) {
    const r = { id: i, score: rng.nextInt(-50, 50), label: `grp-${rng.nextInt(0, 30)}` };
    rows[i] = r;
    table.append(r);
  }
  const expAsc = rows.map((r, i) => ({ r, i })).sort((a, b) => (a.r.score - b.r.score) || (a.i - b.i)).map((x) => x.i);
  const expDesc = rows.map((r, i) => ({ r, i })).sort((a, b) => (b.r.score - a.r.score) || (a.i - b.i)).map((x) => x.i);
  assert.deepEqual([...table.sortIndices('score')], expAsc);
  assert.deepEqual([...table.sortIndices('score', { desc: true })], expDesc);

  const expStrAsc = rows.map((r, i) => ({ r, i })).sort((a, b) => (a.r.label < b.r.label ? -1 : a.r.label > b.r.label ? 1 : a.i - b.i)).map((x) => x.i);
  assert.deepEqual([...table.sortIndices('label')], expStrAsc);
});

test('fuzz: color packing, endianness, hex round-trip, and opaque blend invariants', () => {
  for (let i = 0; i < 200; i += 1) {
    const r = rng.nextInt(0, 255);
    const g = rng.nextInt(0, 255);
    const b = rng.nextInt(0, 255);
    const a = rng.nextInt(0, 255);
    const rgba = packRgba(r, g, b, a);
    assert.equal(abgrToRgba(rgbaToAbgr(rgba)), rgba);
    assert.equal(parseHexColor(toHexColor(rgba, true)), rgba);
    const opaque = packRgba(r, g, b, 255);
    assert.equal(blendOver(opaque, 0x112233ff), opaque);
    assert.equal(blendOver(packRgba(r, g, b, 0), 0x112233ff), 0x112233ff);
  }
});
