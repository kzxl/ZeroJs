# ZeroJs

**Sovereign, Zero-Dependency, WinterCG-Pure ES2022 JavaScript Tier (`@kzxl/zerojs`)** within **`ZeroUniverse`**.

Built with **Option 1 (Pure ES2022 ESM + `// @ts-check` JSDoc + co-located `.d.ts`)**: zero external runtime dependencies, zero build step, zero `node:*` / DOM / `Buffer` / `process` globals inside `src/`. Runs identically on **Cloudflare Workers (`workerd`)**, **Browsers**, **Node.js (>=20)**, **Bun**, and **Deno**.

---

## Modular Architecture (6 Subpath Modules — 7.6 KB Gzip Total)

| Subpath | Raw | Gzip (L9) | Key Exports |
| :--- | ---: | ---: | :--- |
| `@kzxl/zerojs/result` | 1,832 B | 584 B | `ZeroError`, `ok`, `err`, `errFrom`, `isOk`, `isErr`, `unwrap`, `unwrapOr` |
| `@kzxl/zerojs/math` | 3,053 B | 895 B | `clamp`, `clampInt`, `assertSafeInt`, `addSafe`, `subSafe`, `mulSafe`, `divFloor`, `scalePermille` (BigInt overflow fallback), `toDayIndex360`, `fromDayIndex360`, `addDays360` |
| `@kzxl/zerojs/rng` | 3,066 B | 974 B | `createMulberry32` (bit-exact `SimT` parity), `createSplitMix64` (64-bit `BigInt` + hex state serialization) |
| `@kzxl/zerojs/graph` | 6,972 B | 2,088 B | `createGraph`, `shortestPath` (binary min-heap Dijkstra, deterministic tie-break), `bfsBounded`, `hasCycle` (iterative directed/undirected) |
| `@kzxl/zerojs/collections` | 4,496 B | 1,308 B | `RingDeque` (power-of-two circular buffer, `grow`/`drop-oldest`/`throw`), `LruTtlCache` (O(1) Map LRU + injectable clock TTL) |
| `@kzxl/zerojs/wire` | 7,025 B | 1,778 B | `ZeroWire` binary framing (`0xAA 0x55` SOF, CRC16-CCITT `0x1021`/`0xFFFF` LE, `crc16([]) === 0`), `encodeInto`, `decodeInto`, `streamSync` |

**Total:** **26,444 B raw / 7,627 B gzip** (`"sideEffects": false`, tree-shakeable per subpath).

```text
ZeroJs/
├── package.json            # @kzxl/zerojs, type: module, 0 deps, subpath exports
├── tsconfig.json           # checkJs + strict + noEmit (zero build step)
├── src/
│   ├── index.js / .d.ts    # Root barrel re-exports
│   ├── result/
│   ├── math/
│   ├── rng/
│   ├── graph/
│   ├── collections/
│   └── wire/
├── test/                   # node:test suites + WinterCG purity gate
└── bench/run.js            # Reproducible size + micro-benchmark harness
```

---

## Measured Benchmarks (Node `v26.13.0`)

| Benchmark | Iterations | Time / op | Throughput |
| :--- | ---: | ---: | ---: |
| `wire.encodeInto (25B)` | 500,000 | **93.8 ns** | **10.66M ops/s** |
| `wire.decodeInto (25B, zero-copy)` | 500,000 | **129.0 ns** | **7.75M ops/s** |
| `wire.decodeInto (25B, reuse buf)` | 500,000 | **178.0 ns** | **5.62M ops/s** |
| `rng.mulberry32.nextInt(1, 100)` | 1,000,000 | **19.7 ns** | **50.67M ops/s** |
| `rng.splitMix64.nextInt(1, 100)` | 500,000 | **281.4 ns** | **3.55M ops/s** |
| `graph.shortestPath (36N / 60E)` | 50,000 | **1,813.9 ns** | **551.3K ops/s** |
| `collections.RingDeque (1k cycle)` | 2,000 | **7.18 µs** | **139.3K ops/s (9.5x faster)** |
| `Array.push + shift (1k cycle)` | 2,000 | 68.20 µs | 14.7K ops/s |
| `collections.LruTtlCache.get (hit)` | 500,000 | **448.3 ns** | **2.23M ops/s** |
| `collections.LruTtlCache.set (evict)` | 200,000 | **504.7 ns** | **1.98M ops/s** |

---

## Quick Integration

### 1. Cloudflare Workers (`SimT`)
Link locally in `package.json`: `"@kzxl/zerojs": "file:../../../ZeroUniverse/ZeroJs"` (or vendor the single subpath file directly):
```js
import { createMulberry32, createSplitMix64 } from '@kzxl/zerojs/rng';
import { scalePermille, toDayIndex360, fromDayIndex360 } from '@kzxl/zerojs/math';
import { createGraph, shortestPath } from '@kzxl/zerojs/graph';
```

### 2. Node ESM (`z-plugin` / `z-atlas`)
```js
import { RingDeque, LruTtlCache } from '@kzxl/zerojs/collections';
import { createGraph, bfsBounded, hasCycle } from '@kzxl/zerojs/graph';
```

### 3. Browser / `ZeroPhp` (Zero Build)
```html
<script type="module">
  import { createSplitMix64 } from '/vendor/zerojs/rng/index.js';
  const rng = createSplitMix64(42n);
</script>
```

### 4. `ZeroWire` Gateway Interop (`ZeroC` / `ZeroRust` / `ZeroGo` / `ZeroPlatform`)
```js
import { MAX_FRAME_SIZE, MAX_PAYLOAD, encodeInto, decodeInto, streamSync } from '@kzxl/zerojs/wire';

const tx = new Uint8Array(MAX_FRAME_SIZE);
const len = encodeInto({ seq: 1, msgId: 0x10, payload: new Uint8Array([1, 2, 3]) }, tx);
const out = { seq: 0, msgId: 0, payloadLength: 0, payload: new Uint8Array(0) };
const rxBuf = new Uint8Array(MAX_PAYLOAD);
decodeInto(tx, out, rxBuf, 0, len);
```

---

## Verification

```bash
npm test       # 21/21 unit + WinterCG purity tests (node --test)
npm run bench  # Module raw/gzip sizes + micro-benchmarks
```

---

## License

Architected and developed by **Phong Võ** (`kzxl`). Released under the permissive **MIT License** ([LICENSE](LICENSE)).
