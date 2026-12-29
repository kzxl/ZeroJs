import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { encodeInto, decodeInto, MAX_FRAME_SIZE, MAX_PAYLOAD } from '../src/wire/index.js';
import { createMulberry32, createSplitMix64 } from '../src/rng/index.js';
import { createGraph, shortestPath } from '../src/graph/index.js';
import { RingDeque, LruTtlCache } from '../src/collections/index.js';
import { ByteWriter, ByteReader, toBase64Url, fromBase64Url } from '../src/bytes/index.js';
import { TokenBucket } from '../src/resilience/index.js';
import { v, safeParse } from '../src/validate/index.js';
import { createEventBus } from '../src/events/index.js';
import { hashCanonical } from '../src/hash/index.js';
import { createRouter } from '../src/http/index.js';
import { catmullRomSvgPath } from '../src/geom/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function measure(name, iterations, fn) {
  for (let i = 0; i < Math.min(iterations, 5000); i += 1) fn();
  const start = performance.now();
  for (let i = 0; i < iterations; i += 1) fn();
  const elapsedMs = performance.now() - start;
  const nsPerOp = (elapsedMs * 1e6) / iterations;
  const opsPerSec = Math.round(iterations / (elapsedMs / 1000));
  return { name, iterations, elapsedMs: Number(elapsedMs.toFixed(2)), nsPerOp: Number(nsPerOp.toFixed(1)), opsPerSec };
}

// 1. Module sizes (raw & gzip)
const modules = ['result', 'math', 'rng', 'graph', 'collections', 'wire', 'bytes', 'resilience', 'async', 'validate', 'events', 'hash', 'http', 'geom'];
const sizes = modules.map((mod) => {
  const buf = fs.readFileSync(path.join(ROOT, 'src', mod, 'index.js'));
  const gz = zlib.gzipSync(buf, { level: 9 });
  return { module: `@kzxl/zerojs/${mod}`, rawBytes: buf.length, gzipBytes: gz.length };
});

// 2. Micro-benchmarks
const payload = new TextEncoder().encode('sensor-payload-1234567890'); // 25 bytes (matches ZeroGo)
const frame = { seq: 1, msgId: 2, payload };
const wireBuf = new Uint8Array(MAX_FRAME_SIZE);
const payloadBuf = new Uint8Array(MAX_PAYLOAD);
const outFrame = { seq: 0, msgId: 0, payloadLength: 0, payload: new Uint8Array(0) };
const frameLen = encodeInto(frame, wireBuf, 0);

const m32 = createMulberry32(123456789);
const sm64 = createSplitMix64(123456789n);

// 36-node, 60-edge weighted graph matching SimT scale
const edges = [];
for (let i = 0; i < 35; i += 1) edges.push({ from: i + 1, to: i + 2, weight: (i % 5) + 1 });
for (let i = 0; i < 25; i += 1) edges.push({ from: (i * 3) % 36 + 1, to: (i * 7 + 5) % 36 + 1, weight: (i % 4) + 2 });
const graph = createGraph(edges, { directed: false });

const deque = new RingDeque({ initialCapacity: 64 });
const arrQueue = [];
const cache = new LruTtlCache({ maxSize: 256, ttlMs: 60_000 });
for (let i = 0; i < 200; i += 1) cache.set(`k${i}`, i);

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
let sink = 0;
bus.on('tick', (x) => { sink += x; });
bus.on('tick', (x) => { sink += x + 1; });
bus.on('tick', (x) => { sink += x + 2; });

const router = createRouter()
  .get('/api/health', () => 1)
  .get('/api/saves', () => 2)
  .post('/api/saves/:id/open', () => 3)
  .get('/api/screens/:screenId', () => 4);

const curvePoints = [
  { x: 10, y: 20 }, { x: 80, y: 60 }, { x: 160, y: 30 }, { x: 240, y: 120 }, { x: 320, y: 90 }, { x: 400, y: 150 },
];

const results = [
  measure('wire.encodeInto (25B)', 500_000, () => { sink += encodeInto(frame, wireBuf, 0); }),
  measure('wire.decodeInto (25B, reuse buf)', 500_000, () => { sink += decodeInto(wireBuf, outFrame, payloadBuf, 0, frameLen); }),
  measure('wire.decodeInto (25B, zero-copy)', 500_000, () => { sink += decodeInto(wireBuf, outFrame, null, 0, frameLen); }),
  measure('rng.mulberry32.nextInt(1,100)', 1_000_000, () => { sink += m32.nextInt(1, 100); }),
  measure('rng.splitMix64.nextInt(1,100)', 500_000, () => { sink += sm64.nextInt(1, 100); }),
  measure('graph.shortestPath (36N/60E)', 50_000, () => { sink += shortestPath(graph, 1, 36).cost; }),
  measure('collections.RingDeque (1k cycle)', 2_000, () => {
    deque.clear();
    for (let i = 0; i < 1000; i += 1) deque.push(i);
    for (let i = 0; i < 1000; i += 1) sink += deque.shift() ?? 0;
  }),
  measure('Array.push+shift (1k cycle)', 2_000, () => {
    arrQueue.length = 0;
    for (let i = 0; i < 1000; i += 1) arrQueue.push(i);
    for (let i = 0; i < 1000; i += 1) sink += arrQueue.shift() ?? 0;
  }),
  measure('collections.LruTtlCache.get (hit)', 500_000, () => { sink += cache.get('k42') ?? 0; }),
  measure('collections.LruTtlCache.set (evict)', 200_000, () => { cache.set(`x${sink & 511}`, sink); }),
  measure('bytes.ByteWriter+Reader (rt)', 200_000, () => {
    writer.reset().writeU32LE(42).writeVarUint(123456).writeUtf8('ZeroJs');
    const r = new ByteReader(writer.view());
    sink += r.readU32LE() + r.readVarUint() + r.readUtf8().length;
  }),
  measure('bytes.base64url rt (32B)', 200_000, () => {
    const enc = toBase64Url(sampleBytes32);
    sink += fromBase64Url(enc)[0];
  }),
  measure('validate.safeParse (nested DTO)', 100_000, () => {
    const res = safeParse(orderSchema, orderSample);
    sink += res.ok ? res.value.id : 0;
  }),
  measure('events.EventBus.emit (3 listeners)', 300_000, () => {
    sink += bus.emit('tick', 1);
  }),
  measure('resilience.TokenBucket.tryTake', 500_000, () => {
    fakeNow += 1;
    sink += bucket.tryTake(1) ? 1 : 0;
  }),
  measure('hash.hashCanonical (order DTO)', 50_000, () => {
    sink += hashCanonical(orderSample).length;
  }),
  measure('http.router.match (:param)', 500_000, () => {
    const m = router.match('POST', '/api/saves/abc123/open');
    sink += m ? m.params.id.length : 0;
  }),
  measure('geom.catmullRomSvgPath (6 pts)', 200_000, () => {
    sink += catmullRomSvgPath(curvePoints).length;
  }),
];

console.log(`=== @kzxl/zerojs Module Sizes (Node ${process.version}) ===`);
console.table(sizes);
const totalRaw = sizes.reduce((s, x) => s + x.rawBytes, 0);
const totalGz = sizes.reduce((s, x) => s + x.gzipBytes, 0);
console.log(`Total ${modules.length} modules: ${totalRaw} B raw / ${totalGz} B gzip\n`);
console.log('=== Benchmarks ===');
console.table(results);
if (sink === -1) console.log(sink);
