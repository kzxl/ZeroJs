# ZeroJs

**Sovereign, Zero-Dependency, WinterCG-Pure ES2022 JavaScript Tier (`github.com/kzxl/ZeroJs` · `@kzxl/zerojs`)** within **`ZeroUniverse`**.

Built with **Option 1 (Pure ES2022 ESM + `// @ts-check` JSDoc + co-located `.d.ts`)**: zero external runtime dependencies, zero build step, zero `node:*` / DOM / `Buffer` / `process` / `Math.random()` inside `src/`. Runs identically on **Cloudflare Workers (`workerd`)**, **Browsers**, **Node.js (>=20)**, **Bun**, and **Deno**.

---

## Modular Architecture (14 Subpath Modules — 19.6 KB Gzip Total)

| Subpath | Raw | Gzip (L9) | Key Exports |
| :--- | ---: | ---: | :--- |
| `@kzxl/zerojs/result` | 1,832 B | 584 B | `ZeroError`, `ok`, `err`, `errFrom`, `isOk`, `isErr`, `unwrap`, `unwrapOr` |
| `@kzxl/zerojs/math` | 3,053 B | 895 B | `clamp`, `clampInt`, `assertSafeInt`, `addSafe`, `subSafe`, `mulSafe`, `divFloor`, `scalePermille` (BigInt fallback), `toDayIndex360`, `fromDayIndex360`, `addDays360` |
| `@kzxl/zerojs/rng` | 3,066 B | 974 B | `createMulberry32` (bit-exact `SimT` parity), `createSplitMix64` (64-bit `BigInt` + hex state serialization) |
| `@kzxl/zerojs/graph` | 6,972 B | 2,088 B | `createGraph`, `shortestPath` (binary min-heap Dijkstra, deterministic tie-break), `bfsBounded`, `hasCycle` (iterative directed/undirected) |
| `@kzxl/zerojs/collections` | 4,496 B | 1,308 B | `RingDeque` (power-of-two circular buffer, `grow`/`drop-oldest`/`throw`), `LruTtlCache` (O(1) Map LRU + injectable clock TTL) |
| `@kzxl/zerojs/wire` | 7,025 B | 1,778 B | `ZeroWire` binary framing (`0xAA 0x55` SOF, CRC16-CCITT `0x1021`/`0xFFFF` LE, `crc16([]) === 0`), `encodeInto`, `decodeInto`, `streamSync` |
| `@kzxl/zerojs/bytes` | 11,768 B | 2,829 B | `randomBytes`/`randomHex`/`randomUint32`/`randomId` (CSPRNG), `toHex`/`fromHex`, `toBase64Url`/`fromBase64Url`, `equalBytes`, `concatBytes`, LEB128 varint, `ByteWriter`/`ByteReader` |
| `@kzxl/zerojs/resilience` | 5,189 B | 1,743 B | `calculateBackoff` (CSPRNG jitter), `sleep`, `withTimeout`, `retry`, `CircuitBreaker`, `TokenBucket` |
| `@kzxl/zerojs/async` | 4,745 B | 1,571 B | `createDeferred`, `Semaphore`, `mapConcurrent`, `SingleFlight`, `KeyedMutex`, `debounce`, `throttle` |
| `@kzxl/zerojs/validate` | 6,706 B | 1,643 B | `ValidationError`, `v.*` (13 builders), `safeParse`, `parse`, TS `Infer<S>` |
| `@kzxl/zerojs/events` | 2,794 B | 865 B | `createEventBus` (snapshot-safe pub/sub), `createStore` (`Object.is` dedup + `select`) |
| `@kzxl/zerojs/hash` | 2,716 B | 984 B | `fnv1a32`, `fnv1a64`, `fnv1a64Hex`, `stableStringify` (canonical JSON + `BigInt` + cycle check), `hashCanonical` |
| `@kzxl/zerojs/http` | 4,146 B | 1,588 B | `HttpError`, `parseCookies`, `serializeCookie` (CRLF-safe), `jsonResponse`, `errorResponse`, `readJsonBody` (UTF-8 byte limit), `createRouter` |
| `@kzxl/zerojs/geom` | 4,034 B | 1,252 B | `vec2`, `dist`/`dist2`, `lerp`/`invLerp`/`clamp01`/`smoothstep`, `rect*`, `createViewport` (pan/zoom/cull), `catmullRomSvgPath` |

**Total:** **68,542 B raw / 20,102 B gzip** (`"sideEffects": false`, tree-shakeable per subpath).

---

## Measured Benchmarks (Node `v26.13.0`)

| Benchmark | Iterations | Time / op | Throughput |
| :--- | ---: | ---: | ---: |
| `wire.encodeInto (25B)` | 500,000 | **93.6 ns** | **10.69M ops/s** |
| `wire.decodeInto (25B, zero-copy)` | 500,000 | **131.2 ns** | **7.62M ops/s** |
| `wire.decodeInto (25B, reuse buf)` | 500,000 | **179.3 ns** | **5.58M ops/s** |
| `rng.mulberry32.nextInt(1, 100)` | 1,000,000 | **15.1 ns** | **66.23M ops/s** |
| `rng.splitMix64.nextInt(1, 100)` | 500,000 | **253.9 ns** | **3.94M ops/s** |
| `graph.shortestPath (36N / 60E)` | 50,000 | **1,809.8 ns** | **552.6K ops/s** |
| `collections.RingDeque (1k cycle)` | 2,000 | **7.10 µs** | **140.9K ops/s (9.8x faster)** |
| `Array.push + shift (1k cycle)` | 2,000 | 69.87 µs | 14.3K ops/s |
| `collections.LruTtlCache.get (hit)` | 500,000 | **438.4 ns** | **2.28M ops/s** |
| `collections.LruTtlCache.set (evict)` | 200,000 | **500.9 ns** | **2.00M ops/s** |
| `bytes.ByteWriter+Reader (rt)` | 200,000 | **1,053.1 ns** | **949.6K ops/s** |
| `bytes.base64url rt (32B)` | 200,000 | **839.3 ns** | **1.19M ops/s** |
| `validate.safeParse (nested DTO)` | 100,000 | **677.8 ns** | **1.48M ops/s** |
| `events.EventBus.emit (3 listeners)` | 300,000 | **92.7 ns** | **10.79M ops/s** |
| `resilience.TokenBucket.tryTake` | 500,000 | **16.1 ns** | **61.97M ops/s** |
| `hash.hashCanonical (order DTO)` | 50,000 | **9.93 µs** | **100.7K ops/s** |
| `http.router.match (:param)` | 500,000 | **532.3 ns** | **1.88M ops/s** |
| `geom.catmullRomSvgPath (6 pts)` | 200,000 | **4.21 µs** | **237.4K ops/s** |

---

## Quick Integration

```js
// Cloudflare Workers (SimT) / Edge
import { createMulberry32, createSplitMix64 } from '@kzxl/zerojs/rng';
import { toDayIndex360, fromDayIndex360, addDays360, scalePermille } from '@kzxl/zerojs/math';
import { createGraph, shortestPath } from '@kzxl/zerojs/graph';
import { createRouter, readJsonBody, jsonResponse, errorResponse, parseCookies, serializeCookie } from '@kzxl/zerojs/http';
import { randomId, randomUint32 } from '@kzxl/zerojs/bytes';
import { KeyedMutex } from '@kzxl/zerojs/async';
import { hashCanonical } from '@kzxl/zerojs/hash';
import { v, safeParse } from '@kzxl/zerojs/validate';
```

## Verification

```bash
npm test       # 56/56 unit + WinterCG purity tests (node --test)
npm run bench  # Module raw/gzip sizes + 18 micro-benchmarks
```

---

## License

Architected and developed by **Phong Võ** (`kzxl`). Released under the permissive **MIT License** ([LICENSE](LICENSE)).
