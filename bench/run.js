import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { encodeInto, decodeInto, MAX_FRAME_SIZE, MAX_PAYLOAD } from '../src/wire/index.js';
import { createMulberry32, createSplitMix64 } from '../src/rng/index.js';
import { createGraph, createPathScratch, shortestPath } from '../src/graph/index.js';
import { RingDeque, LruTtlCache, BinaryHeap, BitSet } from '../src/collections/index.js';
import { ByteWriter, ByteReader, toBase64Url, fromBase64Url, timingSafeEqual } from '../src/bytes/index.js';
import { TokenBucket } from '../src/resilience/index.js';
import { v, safeParse } from '../src/validate/index.js';
import { createEventBus } from '../src/events/index.js';
import { hashCanonical, hashCanonical32, crc32, fnv1a32, sha256Hex } from '../src/hash/index.js';
import { createRouter, withHeaders, computeEtag, withEtag, signToken, verifyToken } from '../src/http/index.js';
import { createLazyRegistry, computeVirtualWindow } from '../src/lazy/index.js';
import { catmullRomSvgPath, sampleCatmullRom, createCamera2D } from '../src/geom/index.js';
import { createMemoryBackend, createDocumentStore, createIndexedDbBackend, createFallbackBackend } from '../src/storage/index.js';
import { createSoATable } from '../src/ecs/index.js';
import { formatInt, formatIntSafe, formatCompact, normalizeSearch, stripDiacritics } from '../src/text/index.js';
import { createSpatialHash } from '../src/spatial/index.js';
import { blendOver } from '../src/color/index.js';
import {
  encodeSnapshot,
  decodeSnapshot,
  diffState,
  encodePatch,
  encodeBinaryEnvelope,
  decodeBinaryEnvelope,
} from '../src/codec/index.js';
import { createSearchIndex } from '../src/search/index.js';
import { createColumnTable } from '../src/table/index.js';
import { aesGcmEncrypt, aesGcmDecrypt, signJwt, verifyJwt } from '../src/crypto/index.js';
import { uuidV7, ulid } from '../src/id/index.js';
import { nextCronDate, parseCron } from '../src/time/index.js';
import { parseCsv } from '../src/csv/index.js';
import { compileExpr } from '../src/expr/index.js';
import { lttbDownsample, fftRadix2 } from '../src/signal/index.js';
import { createNoise2D } from '../src/noise/index.js';
import { createGcraLimiter } from '../src/ratelimit/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAMPLES = 5;

function percentile(sorted, p) {
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return sorted[idx];
}

function measure(name, iterations, fn) {
  // Warmup to stabilize V8 inline caches and TurboFan optimization.
  const warmup = Math.min(iterations, 2000);
  for (let i = 0; i < warmup; i += 1) fn();

  const nsSamples = [];
  for (let s = 0; s < SAMPLES; s += 1) {
    const start = performance.now();
    for (let i = 0; i < iterations; i += 1) fn();
    const elapsedMs = performance.now() - start;
    nsSamples.push((elapsedMs * 1e6) / iterations);
  }
  nsSamples.sort((a, b) => a - b);
  const medianNs = nsSamples[Math.floor(nsSamples.length / 2)];
  const p95Ns = percentile(nsSamples, 0.95);
  const opsPerSec = Math.round(1e9 / medianNs);
  return {
    name,
    iterations,
    medianNs: Number(medianNs.toFixed(1)),
    p95Ns: Number(p95Ns.toFixed(1)),
    opsPerSec,
  };
}

// 1. Module sizes (raw & gzip) across all 36 modules
const modules = [
  'result', 'math', 'rng', 'graph', 'collections', 'wire',
  'bytes', 'resilience', 'async', 'validate', 'events',
  'hash', 'http', 'geom', 'ecs', 'text', 'log',
  'spatial', 'color', 'codec', 'search', 'table', 'storage', 'lazy',
  'crypto', 'id', 'stream', 'time', 'csv', 'net', 'sync', 'i18n',
  'expr', 'signal', 'noise', 'ratelimit',
];
function listJsRecursive(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listJsRecursive(full));
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  out.sort();
  return out;
}
const sizes = modules.map((mod) => {
  const modDir = path.join(ROOT, 'src', mod);
  const combined = Buffer.concat(listJsRecursive(modDir).map((f) => fs.readFileSync(f)));
  const gz = zlib.gzipSync(combined, { level: 9 });
  return { module: `@kzxl/zerojs/${mod}`, rawBytes: combined.length, gzipBytes: gz.length };
});

// 2. Fixture setup
let sink = 0;
const benchRng = createMulberry32(424242);

// Wire
const payload = new TextEncoder().encode('sensor-payload-1234567890');
const frame = { seq: 1, msgId: 2, payload };
const wireBuf = new Uint8Array(MAX_FRAME_SIZE);
const outFrame = { seq: 0, msgId: 0, payloadLength: 0, payload: new Uint8Array(0) };
const frameLen = encodeInto(frame, wireBuf, 0);

// RNG
const m32 = createMulberry32(123456789);
const sm64 = createSplitMix64(123456789n);

// Graph
const edges = [];
for (let i = 0; i < 35; i += 1) edges.push({ from: i + 1, to: i + 2, weight: (i % 5) + 1 });
for (let i = 0; i < 25; i += 1) edges.push({ from: (i * 3) % 36 + 1, to: (i * 7 + 5) % 36 + 1, weight: (i % 4) + 2 });
const graph = createGraph(edges, { directed: false });
const graphScratch = createPathScratch(graph);

// Collections
const deque = new RingDeque({ initialCapacity: 64 });
const arrQueue = [];
const cache = new LruTtlCache({ maxSize: 256, ttlMs: 60_000 });
for (let i = 0; i < 200; i += 1) cache.set(`k${i}`, i);
const bitset = new BitSet(1024);
const heap = new BinaryHeap();

// Bytes / resilience / validate / events / http / geom / ecs
const writer = new ByteWriter(128);
const sampleBytes32 = Uint8Array.from({ length: 32 }, (_, i) => i * 7);
let fakeNow = 0;
const bucket = new TokenBucket({ capacity: 1_000_000, refillPerSec: 1_000_000, now: () => fakeNow });
const orderSchema = v.object({
  id: v.int({ min: 1 }),
  buyer: v.object({ name: v.string({ min: 2, trim: true }), tier: v.enumOf(['std', 'vip']) }),
  items: v.array(v.object({ sku: v.string({ min: 1 }), qty: v.int({ min: 1 }), price: v.int({ min: 0 }) }), { min: 1 }),
});
const orderSample = { id: 101, buyer: { name: 'Phong', tier: 'vip' }, items: [{ sku: 'A1', qty: 2, price: 500 }] };
const bus = createEventBus();
bus.on('tick', (x) => { sink += x; });
bus.on('tick', (x) => { sink += x + 1; });
bus.on('tick', (x) => { sink += x + 2; });
const router = createRouter()
  .get('/api/health', () => 1)
  .get('/api/saves', () => 2)
  .post('/api/saves/:id/open', () => 3)
  .get('/api/screens/:screenId', () => 4)
  .get('/assets/*path', () => 5);
const curvePoints = [
  { x: 10, y: 20 }, { x: 80, y: 60 }, { x: 160, y: 30 }, { x: 240, y: 120 }, { x: 320, y: 90 }, { x: 400, y: 150 },
];
const camBench = createCamera2D({ mapWidth: 2800, mapHeight: 1880, viewWidth: 1280, viewHeight: 720, zoom: 0.7 });
camBench.focusWorld(1600, 1000, 0.9);
const weightedTable = Array.from({ length: 8 }, (_, i) => ({ value: i + 1, weight: (i + 1) * 5 }));
const baseHttpRes = new Response('ok', { status: 200, headers: { 'Content-Type': 'application/json' } });
const soa = createSoATable(1000, { x: 'f32', y: 'f32', vx: 'f32', vy: 'f32' });
for (let i = 0; i < 1000; i += 1) {
  soa.alloc();
  soa.columns.vx[i] = 1.5;
  soa.columns.vy[i] = -0.5;
}

// Spatial (2,000 entities)
const entityCount = 2000;
const entities = new Array(entityCount);
const spatialHash = createSpatialHash({ cellSize: 40, maxEntities: entityCount, tableSize: 4096 });
for (let i = 0; i < entityCount; i += 1) {
  const e = { id: i + 1, x: benchRng.next() * 2000, y: benchRng.next() * 2000, r: 4 };
  entities[i] = e;
  spatialHash.insert(e.id, e.x, e.y, e.r);
}
const spatialOut = [];

// Color (10k packed u32 vs object blend)
const colorCount = 10_000;
const srcColors = new Uint32Array(colorCount);
const dstColors = new Uint32Array(colorCount);
const srcObjs = new Array(colorCount);
const dstObjs = new Array(colorCount);
for (let i = 0; i < colorCount; i += 1) {
  const sr = (i * 17) & 255;
  const sg = (i * 31) & 255;
  const sb = (i * 47) & 255;
  const sa = 1 + ((i * 13) & 254);
  const dr = (i * 23) & 255;
  const dg = (i * 41) & 255;
  const db = (i * 59) & 255;
  srcColors[i] = ((sr << 24) | (sg << 16) | (sb << 8) | sa) >>> 0;
  dstColors[i] = ((dr << 24) | (dg << 16) | (db << 8) | 255) >>> 0;
  srcObjs[i] = { r: sr, g: sg, b: sb, a: sa };
  dstObjs[i] = { r: dr, g: dg, b: db, a: 255 };
}
function blendOverObj(s, d) {
  const sa = s.a / 255;
  const da = d.a / 255;
  const oa = sa + da * (1 - sa);
  return {
    r: Math.round((s.r * sa + d.r * da * (1 - sa)) / oa),
    g: Math.round((s.g * sa + d.g * da * (1 - sa)) / oa),
    b: Math.round((s.b * sa + d.b * da * (1 - sa)) / oa),
    a: Math.round(oa * 255),
  };
}

// Codec (36-city save)
const citySave = {
  version: 4,
  day: 420,
  cities: Array.from({ length: 36 }, (_, i) => ({
    id: `city-${i}`,
    region: i % 3 === 0 ? 'north' : i % 3 === 1 ? 'central' : 'south',
    population: 100_000 + i * 50_000,
    inventoryRice: 1000 + i * 123,
    priceIndex: 0.95 + (i % 7) * 0.05,
    active: (i & 1) === 0,
  })),
};
const utf8Enc = new TextEncoder();
const utf8Dec = new TextDecoder();
const codecBytes = encodeSnapshot(citySave).length;
const jsonBytes = utf8Enc.encode(JSON.stringify(citySave)).length;
const citySaveNext = structuredClone(citySave);
citySaveNext.day += 1;
citySaveNext.cities[5].inventoryRice += 250;
const deltaBytes = encodePatch(diffState(citySave, citySaveNext)).length;

// Search (2,000 Vietnamese docs, coprime 8 cities x 7 goods = 56 combos)
const viCities = ['Hà Nội', 'Hải Phòng', 'Đà Nẵng', 'Huế', 'Hồ Chí Minh', 'Cần Thơ', 'Nha Trang', 'Buôn Ma Thuột'];
const viGoods = ['gạo tám xoan', 'cà phê robusta', 'lụa tơ tằm', 'nước mắm phú quốc', 'trà thái nguyên', 'gốm bát tràng', 'hạt điều bình phước'];
const searchDocs = new Array(2000);
const searchIndex = createSearchIndex({ maxDocs: 2048 });
for (let i = 0; i < 2000; i += 1) {
  const text = `${viCities[i % viCities.length]} kho ${viGoods[i % viGoods.length]} lô ${i}`;
  searchDocs[i] = { id: i, text };
  searchIndex.add(i, text);
}

// Table (10,000 rows)
const tableRows = new Array(10_000);
const table = createColumnTable({ id: 'i32', score: 'i32', price: 'f64' }, 10_000);
for (let i = 0; i < 10_000; i += 1) {
  const row = { id: i, score: benchRng.nextInt(0, 1_000_000), price: benchRng.next() * 1000 };
  tableRows[i] = row;
  table.append(row);
}

// 3. Comparative benchmarks (baseline vs ZeroJs)
const pairs = [
  {
    pair: 'text.formatInt vs toLocaleString(vi-VN)',
    zero: measure('text.formatInt (1250000)', 200_000, () => { sink += formatInt(1250000).length; }),
    base: measure('Number.toLocaleString(vi-VN)', 10_000, () => { sink += (1250000).toLocaleString('vi-VN').length; }),
  },
  {
    pair: 'collections.RingDeque vs Array.push+shift (1k)',
    zero: measure('collections.RingDeque (1k cycle)', 1_000, () => {
      deque.clear();
      for (let i = 0; i < 1000; i += 1) deque.push(i);
      for (let i = 0; i < 1000; i += 1) sink += deque.shift() ?? 0;
    }),
    base: measure('Array.push+shift (1k cycle)', 1_000, () => {
      arrQueue.length = 0;
      for (let i = 0; i < 1000; i += 1) arrQueue.push(i);
      for (let i = 0; i < 1000; i += 1) sink += arrQueue.shift() ?? 0;
    }),
  },
  {
    pair: 'graph.shortestPath scratch vs fresh alloc',
    zero: measure('graph.shortestPath (scratch)', 20_000, () => { sink += shortestPath(graph, 1, 36, { scratch: graphScratch }).cost; }),
    base: measure('graph.shortestPath (alloc)', 20_000, () => { sink += shortestPath(graph, 1, 36).cost; }),
  },
  {
    pair: 'spatial.SpatialHash.queryRadius vs brute force (2k)',
    zero: measure('spatial.queryRadius (2k, r=60)', 5_000, () => { sink += spatialHash.queryRadius(1000, 1000, 60, spatialOut).length; }),
    base: measure('brute force scan (2k, r=60)', 1_000, () => {
      let c = 0;
      for (let i = 0; i < entityCount; i += 1) {
        const e = entities[i];
        const dx = e.x - 1000;
        const dy = e.y - 1000;
        if (dx * dx + dy * dy <= 64 * 64) c += 1;
      }
      sink += c;
    }),
  },
  {
    pair: 'color.blendOver (10k u32) vs object blend',
    zero: measure('color.blendOver (10k u32)', 500, () => {
      let acc = 0;
      for (let i = 0; i < colorCount; i += 1) acc ^= blendOver(srcColors[i], dstColors[i]);
      sink += acc & 1;
    }),
    base: measure('blendOverObj (10k {r,g,b,a})', 200, () => {
      let acc = 0;
      for (let i = 0; i < colorCount; i += 1) acc ^= blendOverObj(srcObjs[i], dstObjs[i]).r;
      sink += acc & 1;
    }),
  },
  {
    pair: 'codec encode+decode vs JSON (36-city save)',
    zero: measure('codec.encode+decode (36 cities)', 500, () => { sink += decodeSnapshot(encodeSnapshot(citySave)).day; }),
    base: measure('JSON.stringify+parse (36 cities)', 500, () => { sink += JSON.parse(utf8Dec.decode(utf8Enc.encode(JSON.stringify(citySave)))).day; }),
  },
  {
    pair: 'search.SearchIndex vs linear filter (2k VI docs)',
    zero: measure('search.query ("da nang gao")', 1_000, () => { sink += searchIndex.search('da nang gao', { limit: 10, fuzzyFallback: false }).length; }),
    base: measure('linear stripDiacritics+filter (2k)', 200, () => {
      let c = 0;
      for (let i = 0; i < searchDocs.length; i += 1) {
        const t = stripDiacritics(searchDocs[i].text).toLowerCase();
        if (t.includes('da') && t.includes('nang') && t.includes('gao')) c += 1;
      }
      sink += c;
    }),
  },
  {
    pair: 'table.sortIndices vs Array.sort (10k rows)',
    zero: measure('table.sortIndices (10k i32)', 30, () => { sink += table.sortIndices('score')[0]; }),
    base: measure('Array.sort objects (10k rows)', 30, () => {
      const copy = tableRows.slice();
      copy.sort((a, b) => a.score - b.score || a.id - b.id);
      sink += copy[0].id;
    }),
  },
];

const comparativeSummary = pairs.map(({ pair, zero, base }) => ({
  comparison: pair,
  zeroMedianNs: zero.medianNs,
  zeroP95Ns: zero.p95Ns,
  baseMedianNs: base.medianNs,
  speedup: `${(base.medianNs / zero.medianNs).toFixed(2)}x`,
}));

// 4. Core hot-path micro-benchmarks
const coreResults = [
  measure('wire.encodeInto (25B)', 200_000, () => { sink += encodeInto(frame, wireBuf, 0); }),
  measure('wire.decodeInto (25B, zero-copy)', 200_000, () => { sink += decodeInto(wireBuf, outFrame, null, 0, frameLen); }),
  measure('rng.mulberry32.nextInt(1,100)', 500_000, () => { sink += m32.nextInt(1, 100); }),
  measure('rng.splitMix64.nextInt(1,100)', 200_000, () => { sink += sm64.nextInt(1, 100); }),
  measure('collections.BitSet (1k set+count)', 2_000, () => {
    bitset.reset();
    for (let i = 0; i < 1000; i += 2) bitset.set(i);
    sink += bitset.count();
  }),
  measure('collections.BinaryHeap (1k push+pop)', 1_000, () => {
    heap.clear();
    for (let i = 0; i < 1000; i += 1) heap.push((i * 37) & 1023);
    for (let i = 0; i < 1000; i += 1) sink += heap.pop() ?? 0;
  }),
  measure('bytes.ByteWriter+Reader (rt)', 100_000, () => {
    writer.reset().writeU32LE(42).writeVarUint(123456).writeUtf8('ZeroJs');
    const r = new ByteReader(writer.view());
    sink += r.readU32LE() + r.readVarUint() + r.readUtf8().length;
  }),
  measure('bytes.base64url rt (32B)', 100_000, () => {
    const enc = toBase64Url(sampleBytes32);
    sink += fromBase64Url(enc)[0];
  }),
  measure('validate.safeParse (nested DTO)', 50_000, () => {
    const res = safeParse(orderSchema, orderSample);
    sink += res.ok ? res.value.id : 0;
  }),
  measure('events.EventBus.emit (3 listeners)', 150_000, () => {
    sink += bus.emit('tick', 1);
  }),
  measure('resilience.TokenBucket.tryTake', 200_000, () => {
    fakeNow += 1;
    sink += bucket.tryTake(1) ? 1 : 0;
  }),
  measure('hash.hashCanonical (64-bit stream)', 25_000, () => {
    sink += hashCanonical(orderSample).length;
  }),
  measure('hash.hashCanonical32 (32-bit stream)', 25_000, () => {
    sink += hashCanonical32(orderSample) & 1;
  }),
  measure('http.router.match (static O(1))', 200_000, () => {
    const m = router.match('GET', '/api/health');
    sink += m ? 1 : 0;
  }),
  measure('http.router.match (:param zero-split)', 200_000, () => {
    const m = router.match('POST', '/api/saves/abc123/open');
    sink += m ? m.params.id.length : 0;
  }),
  measure('geom.catmullRomSvgPath (6 pts)', 100_000, () => {
    sink += catmullRomSvgPath(curvePoints).length;
  }),
  measure('geom.sampleCatmullRom (6 pts x12)', 50_000, () => {
    sink += sampleCatmullRom(curvePoints, 12).length;
  }),
  measure('geom.createCamera2D (60 proj+step)', 50_000, () => {
    camBench.step(0.016, false);
    let acc = 0;
    for (let i = 0; i < 60; i += 1) acc += camBench.worldToScreen(i * 40, i * 25).sx;
    sink += acc | 0;
  }),
  measure('rng.pickWeighted (8 entries)', 100_000, () => {
    sink += m32.pickWeighted(weightedTable);
  }),
  measure('http.withHeaders (Set-Cookie)', 20_000, () => {
    const r = withHeaders(baseHttpRes, { 'Set-Cookie': 'sid=abc; Path=/' }, { append: true });
    sink += r.status;
  }),
  measure('ecs.SoATable (1k entities tick)', 20_000, () => {
    const { x, y, vx, vy } = soa.columns;
    for (let i = 0; i < soa.count; i += 1) {
      x[i] += vx[i];
      y[i] += vy[i];
    }
    sink += x[0] | 0;
  }),
];

// 5. v0.6.0 Upgrade Benchmarks (CRC32, Binary Envelope, RNG fork/clone, Text, Lazy, HTTP, IDB/KV Metadata)
const hashStr1K = 'Cửu Châu Huyền Lục · SimT '.repeat(40).slice(0, 1024);
const hashBin16K = new Uint8Array(16 * 1024);
for (let i = 0; i < hashBin16K.length; i += 1) hashBin16K[i] = (i * 37 + 13) & 255;

const lazyReg = createLazyRegistry({ alpha: () => 42 }, { maxCached: 16 });
await lazyReg.load('alpha');
const etagPayload = JSON.stringify(citySave);
const etagVal = computeEtag(etagPayload);
const etagReq304 = new Request('https://example.test/atlas', { headers: { 'If-None-Match': etagVal } });

const macA = new Uint8Array(32).fill(0xab);
const macB = new Uint8Array(32).fill(0xab);
macB[31] = 0xac;
const v06SyncResults = [
  measure('hash.crc32 (1KB UTF-8)', 20_000, () => { sink += crc32(hashStr1K) & 1; }),
  measure('hash.fnv1a32 (1KB UTF-8)', 20_000, () => { sink += fnv1a32(hashStr1K) & 1; }),
  measure('hash.crc32 (16KB binary)', 2_000, () => { sink += crc32(hashBin16K) & 1; }),
  measure('hash.fnv1a32 (16KB binary)', 2_000, () => { sink += fnv1a32(hashBin16K) & 1; }),
  measure('bytes.timingSafeEqual (32B)', 200_000, () => { sink += timingSafeEqual(macA, macB) ? 1 : 0; }),
  measure('spatial.nearest (2k entities)', 50_000, () => { sink += spatialHash.nearest(1000, 1000, 200)?.id ?? 0; }),
  measure('search.add (50 VI docs)', 200, () => {
    const idx = createSearchIndex({ maxDocs: 64 });
    for (let i = 0; i < 50; i += 1) idx.add(i, searchDocs[i].text);
    sink += idx.size;
  }),
  measure('rng.mulberry32.clone()', 200_000, () => { sink += m32.clone().getState() & 1; }),
  measure('rng.mulberry32.fork("loot")', 100_000, () => { sink += m32.fork('loot').getState() & 1; }),
  measure('rng.splitMix64.clone()', 200_000, () => { sink += sm64.clone().nextUint32() & 1; }),
  measure('rng.splitMix64.fork("loot")', 100_000, () => { sink += sm64.fork('loot').nextUint32() & 1; }),
  measure('text.formatIntSafe (1250000)', 200_000, () => { sink += formatIntSafe(1250000).length; }),
  measure('text.formatCompact (12500)', 200_000, () => { sink += formatCompact(12500).length; }),
  measure('text.normalizeSearch (VI text)', 50_000, () => { sink += normalizeSearch('  Động   Phủ Thanh Vân  ').length; }),
  measure('lazy.computeVirtualWindow (10k)', 200_000, () => { sink += computeVirtualWindow({ total: 10000, itemHeight: 32, scrollTop: 4200, viewportHeight: 640 }).end; }),
  measure('http.computeEtag (36-city JSON)', 20_000, () => { sink += computeEtag(etagPayload).length; }),
  measure('http.withEtag (304 hit)', 20_000, () => { sink += withEtag(etagReq304, etagPayload).status; }),
];

async function measureAsync(name, iterations, fn) {
  const warmup = Math.min(iterations, 20);
  for (let i = 0; i < warmup; i += 1) await fn(i);
  const msSamples = [];
  for (let s = 0; s < SAMPLES; s += 1) {
    const start = performance.now();
    for (let i = 0; i < iterations; i += 1) await fn(i);
    msSamples.push((performance.now() - start) / iterations);
  }
  msSamples.sort((a, b) => a - b);
  const medianMs = msSamples[Math.floor(msSamples.length / 2)];
  const p95Ms = percentile(msSamples, 0.95);
  return {
    name,
    iterations,
    medianMs: Number(medianMs.toFixed(4)),
    p95Ms: Number(p95Ms.toFixed(4)),
    opsPerSec: Math.round(1000 / medianMs),
  };
}

function makeBenchMockIdb() {
  const stores = new Map();
  const makeReq = (executor) => {
    const req = { result: undefined, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
    queueMicrotask(() => executor(req));
    return req;
  };
  return {
    open(dbName) {
      return makeReq((req) => {
        if (!stores.has(dbName)) stores.set(dbName, new Map());
        const storeMap = stores.get(dbName);
        const db = {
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
        req.result = db;
        req.onsuccess?.();
      });
    },
  };
}

const saveJsonText = JSON.stringify(citySave);
const saveJsonBytes = utf8Enc.encode(saveJsonText);
const envRaw = await encodeBinaryEnvelope(saveJsonBytes, { magic: 'SIMZ', compress: false });
const envGz = await encodeBinaryEnvelope(saveJsonBytes, { magic: 'SIMZ', compress: true, minCompressBytes: 64 });
const idbBackend = createIndexedDbBackend({ indexedDB: makeBenchMockIdb(), dbName: 'bench', storeName: 'kv' });
const fbBackend = createFallbackBackend([idbBackend, createMemoryBackend()]);
await idbBackend.put('save:1', saveJsonText);

const memMetaStore = createDocumentStore({ backend: createMemoryBackend(), keyPrefix: 's:', useBackendMetadata: true });
const hmacSecret = 'zerojs-bench-secret-key';

const v06AsyncResults = [
  await measureAsync('codec.env(raw) enc+dec (36 cities)', 500, async () => {
    const e = await encodeBinaryEnvelope(saveJsonBytes, { magic: 'SIMZ', compress: false });
    sink += (await decodeBinaryEnvelope(e, { magic: 'SIMZ' })).rawLength;
  }),
  await measureAsync('codec.env(gzip) enc+dec (36 cities)', 100, async () => {
    const e = await encodeBinaryEnvelope(saveJsonBytes, { magic: 'SIMZ', compress: true, minCompressBytes: 64 });
    sink += (await decodeBinaryEnvelope(e, { magic: 'SIMZ' })).rawLength;
  }),
  await measureAsync('storage.idb put+get (mock IDB)', 500, async (i) => {
    const k = `k${i & 31}`;
    await idbBackend.put(k, saveJsonText);
    sink += (await idbBackend.get(k))?.length || 0;
  }),
  await measureAsync('storage.fallback(idb->mem) get', 500, async () => {
    sink += (await fbBackend.get('save:1'))?.length || 0;
  }),
  await measureAsync('storage.docStore(kvMeta) put (1-PUT)', 500, async (i) => {
    await memMetaStore.put(`c${i & 31}`, saveJsonText, { id: `c${i & 31}`, day: i });
  }),
  await measureAsync('lazy.registry.load (cache hit)', 500, async () => {
    sink += await lazyReg.load('alpha');
  }),
  await measureAsync('http.signToken+verifyToken (HMAC)', 200, async () => {
    const tok = await signToken('cid_demo_12345', hmacSecret);
    sink += (await verifyToken(tok, hmacSecret))?.length || 0;
  }),
  await measureAsync('hash.sha256Hex (1KB UTF-8)', 500, async () => {
    sink += (await sha256Hex(hashStr1K)).length;
  }),
];

console.log(`=== @kzxl/zerojs Module Sizes (Node ${process.version}, ${SAMPLES} samples/bench) ===`);
console.table(sizes);
const totalRaw = sizes.reduce((s, x) => s + x.rawBytes, 0);
const totalGz = sizes.reduce((s, x) => s + x.gzipBytes, 0);
console.log(`Total ${modules.length} modules: ${totalRaw} B raw / ${totalGz} B gzip`);
console.log(`Codec 36-city save size: ${codecBytes} B vs JSON ${jsonBytes} B (${((1 - codecBytes / jsonBytes) * 100).toFixed(1)}% smaller, ${(jsonBytes / codecBytes).toFixed(2)}x ratio)`);
console.log(`Codec 1-city delta patch: ${deltaBytes} B vs JSON ${jsonBytes} B (${((1 - deltaBytes / jsonBytes) * 100).toFixed(1)}% smaller, ${(jsonBytes / deltaBytes).toFixed(2)}x ratio)`);
console.log(`Binary envelope 36-city: raw=${envRaw.byteLength} B, gzip=${envGz.byteLength} B vs JSON ${saveJsonBytes.byteLength} B (${((1 - envGz.byteLength / saveJsonBytes.byteLength) * 100).toFixed(1)}% smaller, ${(saveJsonBytes.byteLength / envGz.byteLength).toFixed(2)}x ratio)\n`);

console.log('=== Comparative Statistical Benchmarks (ZeroJs vs Baseline) ===');
console.table(comparativeSummary);

console.log('=== Core Hot-Path Micro-Benchmarks ===');
console.table(coreResults);

const crc16K = v06SyncResults.find((r) => r.name.includes('crc32 (16KB'));
const fnv16K = v06SyncResults.find((r) => r.name.includes('fnv1a32 (16KB'));
console.log('=== v0.6.0 Upgrade Sync Benchmarks ===');
console.table(v06SyncResults);
if (crc16K && fnv16K) {
  const crcMBs = (16 * 1024 / (1024 * 1024)) * crc16K.opsPerSec;
  const fnvMBs = (16 * 1024 / (1024 * 1024)) * fnv16K.opsPerSec;
  console.log(`16KB Throughput: crc32=${crcMBs.toFixed(1)} MB/s vs fnv1a32=${fnvMBs.toFixed(1)} MB/s`);
}

console.log('=== v0.6.0 Upgrade Async Benchmarks ===');
console.table(v06AsyncResults);

// 6. v0.8.0 Expansion Benchmarks (12 new modules)
const cronBench = parseCron('0 9 * * 1-5');
const csvSample = 'id,city,qty,note\n' + Array.from({ length: 100 }, (_, i) => `${i},"Hà Nội",${i * 3},"ok ""v${i}"""`).join('\n');
const compiledBenchExpr = compileExpr('clamp(atk * 1.5 - def, 1, 999) + (crit ? 20 : 0)');
const exprCtx = { atk: 42, def: 13, crit: true };
const lttbXs = Float64Array.from({ length: 10_000 }, (_, i) => i);
const lttbYs = Float64Array.from({ length: 10_000 }, (_, i) => Math.sin(i * 0.05) + ((i % 97) === 0 ? 5 : 0));
const fftRe = new Float64Array(256);
const fftIm = new Float64Array(256);
const noiseBench = createNoise2D(1337);
const v08SyncResults = [
  measure('id.uuidV7', 50_000, () => { sink += uuidV7().length; }),
  measure('id.ulid', 50_000, () => { sink += ulid().length; }),
  measure('time.nextCronDate (weekday 9h)', 20_000, () => { sink += nextCronDate(cronBench, 1_767_312_000_000)?.getUTCDate() ?? 0; }),
  measure('csv.parseCsv (100 rows, headers)', 1_000, () => { sink += parseCsv(csvSample, { headers: true }).length; }),
  measure('expr.compiled.evaluate', 100_000, () => { sink += compiledBenchExpr.evaluate(exprCtx); }),
  measure('signal.lttbDownsample (10k->200)', 200, () => { sink += lttbDownsample(lttbXs, lttbYs, 200).xs.length; }),
  measure('signal.fftRadix2 (256 pts)', 5_000, () => { fftRadix2(fftRe, fftIm); sink += fftRe[0] & 1; }),
  measure('noise.simplex2D', 200_000, () => { sink += noiseBench.simplex(12.34, 56.78) > 0 ? 1 : 0; }),
];

const aesKey = new Uint8Array(32).fill(9);
const aesPlain = new TextEncoder().encode(saveJsonText.slice(0, 1024));
const gcraBench = createGcraLimiter({ backend: createMemoryBackend(), ratePerSec: 1_000_000, burst: 1_000_000 });
const v08AsyncResults = [
  await measureAsync('crypto.aesGcm enc+dec (1KB)', 200, async () => {
    const sealed = await aesGcmEncrypt(aesPlain, aesKey);
    sink += (await aesGcmDecrypt(sealed, aesKey)).byteLength;
  }),
  await measureAsync('crypto.signJwt+verifyJwt (HS256)', 200, async () => {
    const jwt = await signJwt({ sub: 'u1' }, hmacSecret, { expiresInSec: 60 });
    sink += (await verifyJwt(jwt, hmacSecret)) ? 1 : 0;
  }),
  await measureAsync('ratelimit.gcra.check (memory)', 500, async () => {
    sink += (await gcraBench.check('k1')).allowed ? 1 : 0;
  }),
];

console.log('\n=== v0.8.0 Expansion Sync Benchmarks ===');
console.table(v08SyncResults);
console.log('=== v0.8.0 Expansion Async Benchmarks ===');
console.table(v08AsyncResults);
if (sink === -1) console.log(sink);
