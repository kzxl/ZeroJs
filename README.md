# ZeroJs

[![CI](https://github.com/kzxl/ZeroJs/actions/workflows/ci.yml/badge.svg)](https://github.com/kzxl/ZeroJs/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-v0.5.0-F7DF1E.svg)](https://github.com/kzxl/ZeroJs/releases/tag/v0.5.0)

**Sovereign, Zero-Dependency, WinterCG-Pure ES2022 JavaScript Tier (`github.com/kzxl/ZeroJs` · `@kzxl/zerojs`)** within **`ZeroUniverse`**.

Built with **Pure ES2022 ESM + `// @ts-check` JSDoc + co-located `.d.ts`**: zero external runtime dependencies, zero build step, zero `node:*` / DOM / `Buffer` / `process` / `Math.random()` inside `src/`. Verified by **115/115 `node --test` tests** (including seeded differential fuzz suites), **strict `tsc --noEmit`**, and **GitHub Actions CI** across Node 20/22.

---

## Modular Architecture (23 Subpath Modules — 46.3 KiB Gzip Total)

| Subpath | Raw | Gzip (L9) | Key Exports |
| :--- | ---: | ---: | :--- |
| `@kzxl/zerojs/result` | 1,832 B | 584 B | `ZeroError`, `ok`, `err`, `errFrom`, `isOk`, `isErr`, `unwrap`, `unwrapOr` |
| `@kzxl/zerojs/math` | 3,053 B | 895 B | `clamp`, `clampInt`, `assertSafeInt`, `addSafe`, `subSafe`, `mulSafe`, `divFloor`, `scalePermille` (BigInt fallback), `toDayIndex360`, `fromDayIndex360`, `addDays360` |
| `@kzxl/zerojs/rng` | 4,925 B | 1,399 B | `createMulberry32` (bit-exact `SimT` parity), `createSplitMix64` (64-bit `BigInt` + hex state serialization), `chance`, `pickWeighted` |
| `@kzxl/zerojs/graph` | 13,585 B | 3,239 B | `createGraph`, `createPathScratch` (flat TypedArray min-heap), `shortestPath`, `aStar`, `bfsBounded`, `hasCycle`, `topologicalSort`, `connectedComponents` |
| `@kzxl/zerojs/collections` | 8,698 B | 2,433 B | `RingDeque`, `LruTtlCache`, `BinaryHeap` (O(n) heapify), `BitSet` (SWAR popcount), `ObjectPool` |
| `@kzxl/zerojs/wire` | 7,025 B | 1,778 B | `ZeroWire` binary framing (`0xAA 0x55`, CRC16-CCITT `0x1021`/`0xFFFF` LE, `crc16([]) === 0`), `encodeInto`, `decodeInto`, `streamSync` |
| `@kzxl/zerojs/bytes` | 11,768 B | 2,829 B | `randomBytes`/`randomHex`/`randomUint32`/`randomId` (CSPRNG), `toHex`/`fromHex`, `toBase64Url`/`fromBase64Url`, `equalBytes`, `concatBytes`, LEB128 varint, `ByteWriter`/`ByteReader` |
| `@kzxl/zerojs/resilience` | 5,189 B | 1,743 B | `calculateBackoff` (CSPRNG jitter), `sleep`, `withTimeout`, `retry`, `CircuitBreaker`, `TokenBucket` |
| `@kzxl/zerojs/async` | 4,745 B | 1,571 B | `createDeferred`, `Semaphore`, `mapConcurrent`, `SingleFlight`, `KeyedMutex`, `debounce`, `throttle` |
| `@kzxl/zerojs/validate` | 9,644 B | 2,371 B | `ValidationError`, `v.*` + `v.coerce.*`, `transform`, `discriminatedUnion`, `tuple`, `uuid`/`email`/`isoDate`, factory `optional`, `safeParse`, `parse`, TS `Infer<S>` |
| `@kzxl/zerojs/events` | 2,794 B | 865 B | `createEventBus` (snapshot-safe pub/sub), `createStore` (`Object.is` dedup + `select`) |
| `@kzxl/zerojs/hash` | 7,718 B | 1,811 B | `fnv1a32`, `fnv1a64`, `fnv1a64Hex`, streaming `createFnv1a32`/`64`, ASCII fast-path `hashCanonical`/`hashCanonical32`, `stableStringify` |
| `@kzxl/zerojs/http` | 9,061 B | 3,005 B | `HttpError`, `createRouter` (O(1) static + zero-split `:param` trie + trailing `*`), `parseCookies`/`serializeCookie`, `parseQuery`, `withCors`, `withHeaders`, `formatSseEvent`, `composeMiddleware`, `readJsonBody`, `jsonResponse`/`errorResponse` |
| `@kzxl/zerojs/geom` | 12,382 B | 3,284 B | `vec2`, `dist*`, `lerp`/`smoothstep`, `rect*`, `createViewport`, `createCamera2D`, `sampleCatmullRom`, `catmullRomSvgPath`, `worldToIso`, `isoToWorld`, `isoDepthKey`, `isoTileBounds` |
| `@kzxl/zerojs/ecs` | 3,635 B | 1,383 B | `createSoATable` (TypedArray swap-remove + generational uint32 handles), `createFixedStep`, `createStateMachine` |
| `@kzxl/zerojs/text` | 3,607 B | 1,394 B | `stripDiacritics` (Vietnamese), `slugify`, `formatInt` (zero-regex / zero-`Intl`), `formatBytes`, `fuzzyScore`, `escapeHtml`, `truncate` |
| `@kzxl/zerojs/log` | 4,095 B | 1,537 B | `LOG_LEVELS`, `redactObject`, `createMemorySink` (`RingDeque`), `createLogger` (zero-alloc when level suppressed) |
| `@kzxl/zerojs/spatial` | 13,210 B | 3,215 B | `createSpatialHash` (flat typed arrays, O(1) free-list + stamp dedup), `createQuadtree` (direct AABB & circle-AABB culling) |
| `@kzxl/zerojs/color` | 8,582 B | 2,558 B | Zero-alloc packed u32 `packRgba`/`packAbgr`/`rgbaToAbgr`/`blendOver`/`lerpRgba`/`premultiplyRgba`, hex parse/format, HSL, WCAG 2.1 LUT `relativeLuminance`/`contrastRatio`/`meetsWcagAA` |
| `@kzxl/zerojs/codec` | 6,877 B | 1,947 B | String-interned binary snapshots (`encodeSnapshot`/`decodeSnapshot`) and immutable structural delta patches (`diffState`/`applyPatch`/`encodePatch`/`decodePatch`) |
| `@kzxl/zerojs/search` | 7,069 B | 2,170 B | `createSearchIndex` (Vietnamese diacritic-insensitive inverted `BitSet` postings, word-level `Math.clz32` intersection, fuzzy fallback) |
| `@kzxl/zerojs/table` | 7,435 B | 2,098 B | `createColumnTable` (TypedArray columns, chained `filterIndices`, stable 4-pass LSD radix `sortIndices` for `i32`/`u32`, `virtualWindow`) |
| `@kzxl/zerojs/storage` | 11,384 B | 3,347 B | `createMemoryBackend`, `createWebStorageBackend`, `createKvBackend`, `createDocumentStore`, `writeEnvelope`, `readEnvelope` |

**Total:** **168,313 B raw / 47,456 B gzip** (`"sideEffects": false`, tree-shakeable per subpath).

---

## Multi-Sample Statistical Benchmarks (Node `v26.13.0`, 5 samples/bench)

### Comparative Benchmarks (ZeroJs vs Baseline)

| Comparison | ZeroJs Median | ZeroJs p95 | Baseline Median | Speedup / Ratio |
| :--- | ---: | ---: | ---: | ---: |
| `text.formatInt` vs `toLocaleString('vi-VN')` | **46.1 ns** | 64.4 ns | 13,509.7 ns | **293.05x faster** |
| `search.SearchIndex` vs linear `stripDiacritics` filter (2k VI docs) | **35.6 µs** | 36.7 µs | 2,394.8 µs | **67.23x faster** |
| `table.sortIndices` (radix `i32`) vs `Array.sort` (10k rows) | **202.6 µs** | 208.9 µs | 2,179.9 µs | **10.76x faster** |
| `spatial.SpatialHash.queryRadius` vs brute force (2k entities) | **372.4 ns** | 406.1 ns | 3,513.7 ns | **9.44x faster** |
| `collections.RingDeque` vs `Array.push+shift` (1k cycle) | **9.4 µs** | 14.4 µs | 71.6 µs | **7.62x faster** |
| `graph.shortestPath` (scratch) vs fresh alloc (36N/60E) | **1,399.2 ns** | 1,496.5 ns | 3,396.9 ns | **2.43x faster** |
| `color.blendOver` (10k packed u32) vs `{r,g,b,a}` object blend | **122.3 µs** | 125.1 µs | 209.3 µs | **1.71x faster** |
| `codec` encode+decode vs native C++ JSON (36-city save) | 97.8 µs | 98.8 µs | 17.3 µs | **0.18x CPU** / **2.80x smaller** |

- **Codec Payload Sizes (36-city save):** `encodeSnapshot` = **1,395 B** vs UTF-8 JSON **3,911 B** (**64.3% smaller, 2.80x ratio**). Note: `codec` intentionally trades JS serialization CPU against native C++ `JSON.stringify/parse` for compact storage/wire size. A 1-city mutation patch currently measures **1,437 B** because `diffState` replaces modified arrays as a whole (array-element diffing is planned for a future release).

### Core Hot-Path Micro-Benchmarks

| Benchmark | Iterations | Median | p95 | Throughput |
| :--- | ---: | ---: | ---: | ---: |
| `resilience.TokenBucket.tryTake` | 200,000 | **15.8 ns** | 16.5 ns | **63.27M ops/s** |
| `rng.mulberry32.nextInt(1, 100)` | 500,000 | **23.7 ns** | 25.4 ns | **42.20M ops/s** |
| `http.router.match` (static O(1)) | 200,000 | **43.3 ns** | 55.5 ns | **23.12M ops/s** |
| `events.EventBus.emit` (3 listeners) | 150,000 | **97.2 ns** | 108.3 ns | **10.29M ops/s** |
| `wire.encodeInto` (25B) | 200,000 | **105.2 ns** | 107.8 ns | **9.51M ops/s** |
| `wire.decodeInto` (25B, zero-copy) | 200,000 | **131.4 ns** | 135.9 ns | **7.61M ops/s** |
| `rng.splitMix64.nextInt(1, 100)` | 200,000 | **266.2 ns** | 268.1 ns | **3.76M ops/s** |
| `http.router.match` (`:param` zero-split) | 200,000 | **334.1 ns** | 350.5 ns | **2.99M ops/s** |
| `collections.BitSet` (1k set+count) | 2,000 | **643.3 ns** | 651.6 ns | **1.55M ops/s** |
| `validate.safeParse` (nested DTO) | 50,000 | **671.3 ns** | 692.2 ns | **1.49M ops/s** |
| `bytes.base64url` round-trip (32B) | 100,000 | **852.8 ns** | 874.6 ns | **1.17M ops/s** |
| `bytes.ByteWriter+Reader` round-trip | 100,000 | **1,096.2 ns** | 1,129.5 ns | **912.3K ops/s** |
| `hash.hashCanonical32` (32-bit ASCII stream) | 25,000 | **1,749.8 ns** | 1,864.7 ns | **571.5K ops/s** |
| `geom.catmullRomSvgPath` (6 pts) | 100,000 | **4,235.7 ns** | 4,289.7 ns | **236.1K ops/s** |
| `geom.sampleCatmullRom` (6 pts x12) | 50,000 | **520.7 ns** | 552.0 ns | **1.92M ops/s** |
| `geom.createCamera2D` (60 proj+step) | 50,000 | **115.9 ns** | 117.0 ns | **8.63M ops/s** |
| `rng.pickWeighted` (8 entries) | 100,000 | **55.6 ns** | 70.0 ns | **17.98M ops/s** |
| `http.withHeaders` (Set-Cookie) | 20,000 | **1,801.2 ns** | 2,679.4 ns | **555.2K ops/s** |
| `hash.hashCanonical` (64-bit ASCII stream) | 25,000 | **6,344.5 ns** | 6,362.0 ns | **157.6K ops/s** |
| `ecs.SoATable` (1k entities tick) | 20,000 | **14,441.7 ns** | 14,552.7 ns | **69.2K ticks/s** |
| `collections.BinaryHeap` (1k push+pop) | 1,000 | **63,343.9 ns** | 63,795.8 ns | **15.8K ops/s** |

---

## Verification

```bash
npm test                                    # 115/115 unit, purity, and seeded fuzz/parity tests
tsc -p tsconfig.json --noEmit               # Strict checkJs + .d.ts type check (exit 0)
npm run bench                               # Module raw/gzip sizes + comparative statistical benchmarks
```

---

## License

Architected and developed by **Phong Võ** (`kzxl`). Released under the permissive **MIT License** ([LICENSE](LICENSE)).
