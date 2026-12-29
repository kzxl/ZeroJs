# ZeroJs

[![CI](https://github.com/kzxl/ZeroJs/actions/workflows/ci.yml/badge.svg)](https://github.com/kzxl/ZeroJs/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-v0.3.0-F7DF1E.svg)](https://github.com/kzxl/ZeroJs)

**Sovereign, Zero-Dependency, WinterCG-Pure ES2022 JavaScript Tier (`github.com/kzxl/ZeroJs` · `@kzxl/zerojs`)** within **`ZeroUniverse`**.

Built with **Pure ES2022 ESM + `// @ts-check` JSDoc + co-located `.d.ts`**: zero external runtime dependencies, zero build step, zero `node:*` / DOM / `Buffer` / `process` / `Math.random()` inside `src/`. Verified by **78/78 `node --test` tests** (including seeded fuzz & differential parity), **strict `tsc --noEmit`**, and **GitHub Actions CI** across Node 20/22.

---

## Modular Architecture (17 Subpath Modules — 27.8 KB Gzip Total)

| Subpath | Raw | Gzip (L9) | Key Exports |
| :--- | ---: | ---: | :--- |
| `@kzxl/zerojs/result` | 1,832 B | 584 B | `ZeroError`, `ok`, `err`, `errFrom`, `isOk`, `isErr`, `unwrap`, `unwrapOr` |
| `@kzxl/zerojs/math` | 3,053 B | 895 B | `clamp`, `clampInt`, `assertSafeInt`, `addSafe`, `subSafe`, `mulSafe`, `divFloor`, `scalePermille` (BigInt fallback), `toDayIndex360`, `fromDayIndex360`, `addDays360` |
| `@kzxl/zerojs/rng` | 3,066 B | 974 B | `createMulberry32` (bit-exact `SimT` parity), `createSplitMix64` (64-bit `BigInt` + hex state serialization) |
| `@kzxl/zerojs/graph` | 10,347 B | 3,079 B | `createGraph`, `shortestPath`, `aStar`, `bfsBounded`, `hasCycle`, `topologicalSort` (canonical Kahn), `connectedComponents` |
| `@kzxl/zerojs/collections` | 8,698 B | 2,433 B | `RingDeque`, `LruTtlCache`, `BinaryHeap` (O(n) heapify), `BitSet` (SWAR popcount), `ObjectPool` |
| `@kzxl/zerojs/wire` | 7,025 B | 1,778 B | `ZeroWire` binary framing (`0xAA 0x55`, CRC16-CCITT `0x1021`/`0xFFFF` LE, `crc16([]) === 0`), `encodeInto`, `decodeInto`, `streamSync` |
| `@kzxl/zerojs/bytes` | 11,768 B | 2,829 B | `randomBytes`/`randomHex`/`randomUint32`/`randomId` (CSPRNG), `toHex`/`fromHex`, `toBase64Url`/`fromBase64Url`, `equalBytes`, `concatBytes`, LEB128 varint, `ByteWriter`/`ByteReader` |
| `@kzxl/zerojs/resilience` | 5,189 B | 1,743 B | `calculateBackoff` (CSPRNG jitter), `sleep`, `withTimeout`, `retry`, `CircuitBreaker`, `TokenBucket` |
| `@kzxl/zerojs/async` | 4,745 B | 1,571 B | `createDeferred`, `Semaphore`, `mapConcurrent`, `SingleFlight`, `KeyedMutex`, `debounce`, `throttle` |
| `@kzxl/zerojs/validate` | 9,644 B | 2,371 B | `ValidationError`, `v.*` + `v.coerce.*`, `transform`, `discriminatedUnion`, `tuple`, `uuid`/`email`/`isoDate`, factory `optional`, `safeParse`, `parse`, TS `Infer<S>` |
| `@kzxl/zerojs/events` | 2,794 B | 865 B | `createEventBus` (snapshot-safe pub/sub), `createStore` (`Object.is` dedup + `select`) |
| `@kzxl/zerojs/hash` | 3,464 B | 1,176 B | `fnv1a32`, `fnv1a64` (`BYTE_BIGINT` table), `fnv1a64Hex`, streaming `createFnv1a32`/`64`, `stableStringify`, `hashCanonical`, `hashCanonical32` |
| `@kzxl/zerojs/http` | 7,331 B | 2,643 B | `HttpError`, `createRouter` (O(1) static + segment trie + trailing `*`), `parseCookies`/`serializeCookie`, `parseQuery`, `withCors`, `formatSseEvent`, `composeMiddleware`, `readJsonBody`, `jsonResponse`/`errorResponse` |
| `@kzxl/zerojs/geom` | 4,034 B | 1,252 B | `vec2`, `dist*`, `lerp`/`smoothstep`, `rect*`, `createViewport` (pan/zoom/cull), `catmullRomSvgPath` |
| `@kzxl/zerojs/ecs` | 3,635 B | 1,383 B | `createSoATable` (TypedArray swap-remove + generational uint32 handles), `createFixedStep`, `createStateMachine` |
| `@kzxl/zerojs/text` | 3,356 B | 1,318 B | `stripDiacritics` (Vietnamese), `slugify`, `formatInt` (0-`Intl`), `formatBytes`, `fuzzyScore`, `escapeHtml`, `truncate` |
| `@kzxl/zerojs/log` | 4,095 B | 1,537 B | `LOG_LEVELS`, `redactObject`, `createMemorySink` (`RingDeque`), `createLogger` (zero-alloc when level suppressed) |

**Total:** **94,076 B raw / 28,431 B gzip** (`"sideEffects": false`, tree-shakeable per subpath).

---

## Measured Benchmarks (Node `v26.13.0`)

| Benchmark | Iterations | Time / op | Throughput |
| :--- | ---: | ---: | ---: |
| `wire.encodeInto (25B)` | 500,000 | **97.9 ns** | **10.22M ops/s** |
| `wire.decodeInto (25B, zero-copy)` | 500,000 | **129.1 ns** | **7.75M ops/s** |
| `rng.mulberry32.nextInt(1, 100)` | 1,000,000 | **14.5 ns** | **69.03M ops/s** |
| `rng.splitMix64.nextInt(1, 100)` | 500,000 | **255.8 ns** | **3.91M ops/s** |
| `graph.shortestPath (36N / 60E)` | 50,000 | **1,821.8 ns** | **548.9K ops/s** |
| `collections.RingDeque (1k cycle)` | 2,000 | **7.09 µs** | **140.9K ops/s (10.2x faster)** |
| `Array.push + shift (1k cycle)` | 2,000 | 72.43 µs | 13.8K ops/s |
| `collections.BitSet (1k set+count)` | 5,000 | **642.3 ns** | **1.56M ops/s** |
| `collections.BinaryHeap (1k push+pop)` | 2,000 | **65.04 µs** | **15.4K ops/s** |
| `bytes.ByteWriter+Reader (rt)` | 200,000 | **1,060.7 ns** | **942.8K ops/s** |
| `bytes.base64url rt (32B)` | 200,000 | **836.9 ns** | **1.19M ops/s** |
| `validate.safeParse (nested DTO)` | 100,000 | **680.8 ns** | **1.47M ops/s** |
| `events.EventBus.emit (3 listeners)` | 300,000 | **91.1 ns** | **10.98M ops/s** |
| `resilience.TokenBucket.tryTake` | 500,000 | **16.2 ns** | **61.76M ops/s** |
| `hash.hashCanonical (64-bit)` | 50,000 | **7.36 µs** | **135.9K ops/s** |
| `hash.hashCanonical32 (32-bit)` | 50,000 | **2.91 µs** | **343.8K ops/s (2.5x faster)** |
| `http.router.match (static O(1))` | 500,000 | **46.7 ns** | **21.42M ops/s** |
| `http.router.match (:param trie)` | 500,000 | **495.7 ns** | **2.02M ops/s** |
| `geom.catmullRomSvgPath (6 pts)` | 200,000 | **4.28 µs** | **233.4K ops/s** |
| `ecs.SoATable (1k entities tick)` | 50,000 | **13.93 µs** | **71.8K ticks/s** |
| `text.formatInt (1250000)` | 200,000 | **193.2 ns** | **5.18M ops/s (69.3x faster)** |
| `Number.toLocaleString('vi-VN')` | 50,000 | 13.39 µs | 74.7K ops/s |

---

## Verification

```bash
npm test                                    # 78/78 unit, purity, and seeded fuzz/parity tests
tsc -p tsconfig.json --noEmit               # Strict checkJs + .d.ts type check (exit 0)
npm run bench                               # Module raw/gzip sizes + 22 micro-benchmarks
```

---

## License

Architected and developed by **Phong Võ** (`kzxl`). Released under the permissive **MIT License** ([LICENSE](LICENSE)).
