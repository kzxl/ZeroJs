# ZeroJs

**Sovereign, Zero-Dependency, WinterCG-Pure ES2022 JavaScript Tier (`@kzxl/zerojs`)** within **`ZeroUniverse`**.

Built with **Option 1 (Pure ES2022 ESM + `// @ts-check` JSDoc + co-located `.d.ts`)**: zero external runtime dependencies, zero build step, zero `node:*` / DOM / `Buffer` / `process` / `Math.random()` inside `src/`. Runs identically on **Cloudflare Workers (`workerd`)**, **Browsers**, **Node.js (>=20)**, **Bun**, and **Deno**.

---

## Modular Architecture (11 Subpath Modules — 15.5 KB Gzip Total)

| Subpath | Raw | Gzip (L9) | Key Exports |
| :--- | ---: | ---: | :--- |
| `@kzxl/zerojs/result` | 1,832 B | 584 B | `ZeroError`, `ok`, `err`, `errFrom`, `isOk`, `isErr`, `unwrap`, `unwrapOr` |
| `@kzxl/zerojs/math` | 3,053 B | 895 B | `clamp`, `clampInt`, `assertSafeInt`, `addSafe`, `subSafe`, `mulSafe`, `divFloor`, `scalePermille` (BigInt fallback), `toDayIndex360`, `fromDayIndex360`, `addDays360` |
| `@kzxl/zerojs/rng` | 3,066 B | 974 B | `createMulberry32` (bit-exact `SimT` parity), `createSplitMix64` (64-bit `BigInt` + hex state serialization) |
| `@kzxl/zerojs/graph` | 6,972 B | 2,088 B | `createGraph`, `shortestPath` (binary min-heap Dijkstra, deterministic tie-break), `bfsBounded`, `hasCycle` (iterative directed/undirected) |
| `@kzxl/zerojs/collections` | 4,496 B | 1,308 B | `RingDeque` (power-of-two circular buffer, `grow`/`drop-oldest`/`throw`), `LruTtlCache` (O(1) Map LRU + injectable clock TTL) |
| `@kzxl/zerojs/wire` | 7,025 B | 1,778 B | `ZeroWire` binary framing (`0xAA 0x55` SOF, CRC16-CCITT `0x1021`/`0xFFFF` LE, `crc16([]) === 0`), `encodeInto`, `decodeInto`, `streamSync` |
| `@kzxl/zerojs/bytes` | 10,375 B | 2,502 B | `toHex`/`fromHex`, `toBase64Url`/`fromBase64Url`, `equalBytes`, `concatBytes`, LEB128 `writeVarUint`/`readVarUint`, `ByteWriter`/`ByteReader` (cached `DataView`) |
| `@kzxl/zerojs/resilience` | 5,189 B | 1,743 B | `calculateBackoff` (CSPRNG jitter), `sleep`, `withTimeout`, `retry`, `CircuitBreaker`, `TokenBucket` |
| `@kzxl/zerojs/async` | 4,298 B | 1,470 B | `createDeferred`, `Semaphore` (O(1) linked queue + abort cleanup), `mapConcurrent`, `SingleFlight`, `debounce`, `throttle` |
| `@kzxl/zerojs/validate` | 6,706 B | 1,643 B | `ValidationError`, `v.*` (`string`, `number`, `int`, `boolean`, `literal`, `enumOf`, `array`, `object`, `record`, `optional`, `nullable`, `union`, `refine`), `safeParse`, `parse`, TS `Infer<S>` |
| `@kzxl/zerojs/events` | 2,794 B | 865 B | `createEventBus` (snapshot-safe pub/sub), `createStore` (`Object.is` dedup + `select`) |

**Total:** **55,806 B raw / 15,850 B gzip** (`"sideEffects": false`, tree-shakeable per subpath).

```text
ZeroJs/
├── package.json            # @kzxl/zerojs, type: module, 0 deps, 11 subpath exports
├── tsconfig.json           # checkJs + strict + noEmit (zero build step)
├── src/
│   ├── index.js / .d.ts    # Root barrel re-exports
│   ├── result/             # Monomorphic ok/err + ZeroError
│   ├── math/               # Safe-int, permille, 360-day calendar
│   ├── rng/                # Mulberry32 & SplitMix64
│   ├── graph/              # Min-heap Dijkstra, bounded BFS, iterative cycle
│   ├── collections/        # RingDeque & LruTtlCache
│   ├── wire/               # ZeroWire binary framing (ZeroC/ZeroGo parity)
│   ├── bytes/              # ByteWriter/Reader, varint, hex, base64url
│   ├── resilience/         # Backoff, timeout, retry, CircuitBreaker, TokenBucket
│   ├── async/              # Deferred, Semaphore, mapConcurrent, SingleFlight, debounce/throttle
│   ├── validate/           # Micro schema builder + TS Infer<S>
│   └── events/             # Snapshot-safe EventBus & reactive Store
├── test/                   # 40 node:test tests + WinterCG purity gate
└── bench/run.js            # Reproducible size + micro-benchmark harness
```

---

## Measured Benchmarks (Node `v26.13.0`)

| Benchmark | Iterations | Time / op | Throughput |
| :--- | ---: | ---: | ---: |
| `wire.encodeInto (25B)` | 500,000 | **94.4 ns** | **10.60M ops/s** |
| `wire.decodeInto (25B, zero-copy)` | 500,000 | **123.9 ns** | **8.07M ops/s** |
| `wire.decodeInto (25B, reuse buf)` | 500,000 | **177.5 ns** | **5.63M ops/s** |
| `rng.mulberry32.nextInt(1, 100)` | 1,000,000 | **14.8 ns** | **67.60M ops/s** |
| `rng.splitMix64.nextInt(1, 100)` | 500,000 | **252.2 ns** | **3.96M ops/s** |
| `graph.shortestPath (36N / 60E)` | 50,000 | **1,838.0 ns** | **544.1K ops/s** |
| `collections.RingDeque (1k cycle)` | 2,000 | **7.07 µs** | **141.4K ops/s (10.3x faster)** |
| `Array.push + shift (1k cycle)` | 2,000 | 73.07 µs | 13.7K ops/s |
| `collections.LruTtlCache.get (hit)` | 500,000 | **443.3 ns** | **2.26M ops/s** |
| `collections.LruTtlCache.set (evict)` | 200,000 | **500.1 ns** | **2.00M ops/s** |
| `bytes.ByteWriter+Reader (rt)` | 200,000 | **1,061.3 ns** | **942.2K ops/s** |
| `bytes.base64url rt (32B)` | 200,000 | **887.9 ns** | **1.13M ops/s** |
| `validate.safeParse (nested DTO)` | 100,000 | **696.3 ns** | **1.44M ops/s** |
| `events.EventBus.emit (3 listeners)` | 300,000 | **93.3 ns** | **10.72M ops/s** |
| `resilience.TokenBucket.tryTake` | 500,000 | **16.3 ns** | **61.30M ops/s** |

---

## Quick Integration

### 1. Cloudflare Workers (`SimT`)
```js
import { createMulberry32, createSplitMix64 } from '@kzxl/zerojs/rng';
import { scalePermille, toDayIndex360, fromDayIndex360 } from '@kzxl/zerojs/math';
import { createGraph, shortestPath } from '@kzxl/zerojs/graph';
import { v, safeParse } from '@kzxl/zerojs/validate';
```

### 2. Node ESM (`z-plugin` / `z-atlas`)
```js
import { RingDeque, LruTtlCache } from '@kzxl/zerojs/collections';
import { retry, withTimeout, CircuitBreaker } from '@kzxl/zerojs/resilience';
import { Semaphore, mapConcurrent, SingleFlight } from '@kzxl/zerojs/async';
import { createEventBus, createStore } from '@kzxl/zerojs/events';
```

### 3. Binary / `ZeroWire` Gateway Interop
```js
import { ByteWriter, ByteReader, toBase64Url } from '@kzxl/zerojs/bytes';
import { MAX_FRAME_SIZE, encodeInto, decodeInto, streamSync } from '@kzxl/zerojs/wire';
```

### 4. Browser / `ZeroPhp` (Zero Build)
```html
<script type="module">
  import { createEventBus } from '/vendor/zerojs/events/index.js';
  import { v, safeParse } from '/vendor/zerojs/validate/index.js';
</script>
```

---

## Verification

```bash
npm test       # 40/40 unit + WinterCG purity tests (node --test)
npm run bench  # Module raw/gzip sizes + micro-benchmarks
```

---

## License

Architected and developed by **Phong Võ** (`kzxl`). Released under the permissive **MIT License** ([LICENSE](LICENSE)).
