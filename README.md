# ZeroJs

[![CI](https://github.com/kzxl/ZeroJs/actions/workflows/ci.yml/badge.svg)](https://github.com/kzxl/ZeroJs/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-v0.6.0-F7DF1E.svg)](https://github.com/kzxl/ZeroJs/releases/tag/v0.6.0)

**Sovereign, Zero-Dependency, WinterCG-Pure ES2022 JavaScript Tier (`github.com/kzxl/ZeroJs` · `@kzxl/zerojs`)** within **`ZeroUniverse`**.

Built with **Pure ES2022 ESM + `// @ts-check` JSDoc + co-located `.d.ts`**: zero external runtime dependencies, zero build step, zero `node:*` / DOM / `Buffer` / `process` / `Math.random()` inside `src/`. Verified by **164/164 `node --test` tests** (including `.d.ts` runtime export parity, purity, and seeded differential fuzz suites), **strict `tsc --noEmit`**, and **GitHub Actions CI** across Node 20/22.

---

## Modular Architecture (24 Subpath Modules — 61.6 KiB Gzip Total)

| Subpath | Raw | Gzip (L9) | Key Exports |
| :--- | ---: | ---: | :--- |
| `@kzxl/zerojs/result` | 3,613 B | 1,102 B | `ZeroError` (`status`/`cause`/`meta`/`detail` options), `ok`, `err`, `errFrom`, `isOk`, `isErr`, `unwrap`, `unwrapOr` |
| `@kzxl/zerojs/math` | 3,053 B | 895 B | `clamp`, `clampInt`, `assertSafeInt`, `addSafe`, `subSafe`, `mulSafe`, `divFloor`, `scalePermille` (BigInt fallback), `toDayIndex360`, `fromDayIndex360`, `addDays360` |
| `@kzxl/zerojs/rng` | 7,370 B | 2,120 B | `createMulberry32` (bit-exact `SimT` parity), `createSplitMix64` (64-bit `BigInt` + hex state serialization), `clone()`, `fork(salt)`, `chance`, `pickWeighted` |
| `@kzxl/zerojs/graph` | 13,585 B | 3,239 B | `createGraph`, `createPathScratch` (flat TypedArray min-heap), `shortestPath`, `aStar`, `bfsBounded`, `hasCycle`, `topologicalSort`, `connectedComponents` |
| `@kzxl/zerojs/collections` | 8,698 B | 2,433 B | `RingDeque`, `LruTtlCache`, `BinaryHeap` (O(n) heapify), `BitSet` (SWAR popcount), `ObjectPool` |
| `@kzxl/zerojs/wire` | 7,025 B | 1,778 B | `ZeroWire` binary framing (`0xAA 0x55`, CRC16-CCITT `0x1021`/`0xFFFF` LE, `crc16([]) === 0`), `encodeInto`, `decodeInto`, `streamSync` |
| `@kzxl/zerojs/bytes` | 14,155 B | 3,432 B | `randomBytes`/`randomHex`/`randomUint32`/`randomId` (CSPRNG + optional `{ fallback }`), `toHex`/`fromHex`, `toBase64Url`/`fromBase64Url`, `equalBytes`, `concatBytes`, LEB128 varint, `ByteWriter`/`ByteReader` |
| `@kzxl/zerojs/resilience` | 5,189 B | 1,743 B | `calculateBackoff` (CSPRNG jitter), `sleep`, `withTimeout`, `retry`, `CircuitBreaker`, `TokenBucket` |
| `@kzxl/zerojs/async` | 4,745 B | 1,571 B | `createDeferred`, `Semaphore`, `mapConcurrent`, `SingleFlight`, `KeyedMutex`, `debounce`, `throttle` |
| `@kzxl/zerojs/validate` | 9,644 B | 2,371 B | `ValidationError`, `v.*` + `v.coerce.*`, `transform`, `discriminatedUnion`, `tuple`, `uuid`/`email`/`isoDate`, factory `optional`, `safeParse`, `parse`, TS `Infer<S>` |
| `@kzxl/zerojs/events` | 2,794 B | 865 B | `createEventBus` (snapshot-safe pub/sub), `createStore` (`Object.is` dedup + `select`) |
| `@kzxl/zerojs/hash` | 11,874 B | 2,800 B | Slicing-by-4 IEEE CRC-32 (`CRC32_TABLE`, `updateCrc32`, `crc32`, `crc32Hex`, `createCrc32`), `fnv1a32`/`64`/`64Hex`, streaming `createFnv1a32`/`64`, `hashCanonical`/`hashCanonical32`, `stableStringify` |
| `@kzxl/zerojs/http` | 17,367 B | 5,212 B | `HttpError`, `createRouter`, `hmacSha256`, `signToken`/`verifyToken` (constant-time), `computeEtag`/`withEtag` (RFC 9110 `304`), `createJsonClient` (timeout, retry, breaker, header-aware GET dedupe), cookies/query/CORS/SSE/middleware |
| `@kzxl/zerojs/geom` | 12,382 B | 3,284 B | `vec2`, `dist*`, `lerp`/`smoothstep`, `rect*`, `createViewport`, `createCamera2D`, `sampleCatmullRom`, `catmullRomSvgPath`, `worldToIso`, `isoToWorld`, `isoDepthKey`, `isoTileBounds` |
| `@kzxl/zerojs/ecs` | 3,635 B | 1,383 B | `createSoATable` (TypedArray swap-remove + generational uint32 handles), `createFixedStep`, `createStateMachine` |
| `@kzxl/zerojs/text` | 6,663 B | 2,307 B | `stripDiacritics` (Vietnamese), `normalizeSearch`, `slugify`, `formatInt`/`formatIntSafe`/`formatCompact`, `formatBytes`, `fuzzyScore`, `escapeHtml`, `truncate` |
| `@kzxl/zerojs/log` | 4,095 B | 1,537 B | `LOG_LEVELS`, `redactObject`, `createMemorySink` (`RingDeque`), `createLogger` (zero-alloc when level suppressed) |
| `@kzxl/zerojs/spatial` | 13,210 B | 3,215 B | `createSpatialHash` (flat typed arrays, O(1) free-list + stamp dedup), `createQuadtree` (direct AABB & circle-AABB culling) |
| `@kzxl/zerojs/color` | 8,582 B | 2,558 B | Zero-alloc packed u32 `packRgba`/`packAbgr`/`rgbaToAbgr`/`blendOver`/`lerpRgba`/`premultiplyRgba`, hex parse/format, HSL, WCAG 2.1 LUT `relativeLuminance`/`contrastRatio`/`meetsWcagAA` |
| `@kzxl/zerojs/codec` | 13,676 B | 3,637 B | Bounded `gzipBytes`/`gunzipBytes`, 18-byte binary envelope (`encodeBinaryEnvelope`/`decodeBinaryEnvelope`/`isBinaryEnvelope`), 1-pass `encodeSnapshot`/`decodeSnapshot`, `diffState`/`applyPatch`/`encodePatch`/`decodePatch` |
| `@kzxl/zerojs/search` | 7,069 B | 2,170 B | `createSearchIndex` (Vietnamese diacritic-insensitive inverted `BitSet` postings, word-level `Math.clz32` intersection, fuzzy fallback) |
| `@kzxl/zerojs/table` | 7,435 B | 2,098 B | `createColumnTable` (TypedArray columns, chained `filterIndices`, stable 4-pass LSD radix `sortIndices` for `i32`/`u32`, `virtualWindow`) |
| `@kzxl/zerojs/storage` | 28,436 B | 7,609 B | `createMemoryBackend`, `createWebStorageBackend`, `createKvBackend` (metadata/TTL/`list`/`listAll`), `createIndexedDbBackend` (reconnect & 507 quota mapping), `createFallbackBackend`, `migrateBackend`, `createDocumentStore` (`useBackendMetadata` 1-PUT mode), `writeEnvelope`/`readEnvelope` |
| `@kzxl/zerojs/lazy` | 13,331 B | 3,678 B | `createLazy`, `createLazyRegistry` (SingleFlight + LRU/TTL), `createIdlePrefetcher`, `createResourceLoader`, `computeVirtualWindow` |

**Total:** **227,626 B raw / 63,037 B gzip** (`"sideEffects": false`, tree-shakeable per subpath).

---

## Multi-Sample Statistical Benchmarks (Node `v26.13.0`, 5 samples/bench)

### Comparative Benchmarks (ZeroJs vs Baseline)

| Comparison | ZeroJs Median | ZeroJs p95 | Baseline Median | Speedup / Ratio |
| :--- | ---: | ---: | ---: | ---: |
| `text.formatInt` vs `toLocaleString('vi-VN')` | **44.8 ns** | 57.6 ns | 14,826.0 ns | **330.94x faster** |
| `search.SearchIndex` vs linear `stripDiacritics` filter (2k VI docs) | **39.4 µs** | 68.4 µs | 2,498.4 µs | **63.41x faster** |
| `table.sortIndices` (radix `i32`) vs `Array.sort` (10k rows) | **208.2 µs** | 210.1 µs | 2,175.9 µs | **10.45x faster** |
| `spatial.SpatialHash.queryRadius` vs brute force (2k entities) | **367.7 ns** | 443.4 ns | 3,360.9 ns | **9.14x faster** |
| `collections.RingDeque` vs `Array.push+shift` (1k cycle) | **7.7 µs** | 15.4 µs | 68.8 µs | **8.95x faster** |
| `graph.shortestPath` (scratch) vs fresh alloc (36N/60E) | **1,395.7 ns** | 1,705.4 ns | 3,474.0 ns | **2.49x faster** |
| `color.blendOver` (10k packed u32) vs `{r,g,b,a}` object blend | **125.5 µs** | 133.6 µs | 217.1 µs | **1.73x faster** |
| `codec` encode+decode vs native C++ JSON (36-city save) | 94.8 µs | 96.1 µs | 19.2 µs | **0.20x CPU** / **2.80x smaller** |

- **Codec Payload Sizes (36-city save):** `encodeSnapshot` = **1,395 B** vs UTF-8 JSON **3,911 B** (**64.3% smaller, 2.80x ratio**). `encodeBinaryEnvelope` (gzip) = **596 B** vs JSON **3,911 B** (**84.8% smaller, 6.56x ratio**).

### v0.6.0 Upgrade Benchmarks

| Benchmark | Iterations | Median | p95 | Throughput |
| :--- | ---: | ---: | ---: | ---: |
| `lazy.computeVirtualWindow` (10k) | 200,000 | **17.1 ns** | 23.0 ns | **58.52M ops/s** |
| `text.formatIntSafe` (`1250000`) | 200,000 | **66.7 ns** | 69.0 ns | **15.00M ops/s** |
| `rng.mulberry32.clone()` | 200,000 | **94.6 ns** | 105.6 ns | **10.58M ops/s** |
| `text.formatCompact` (`12500`) | 200,000 | **310.0 ns** | 312.8 ns | **3.23M ops/s** |
| `rng.mulberry32.fork("loot")` | 100,000 | **381.1 ns** | 456.9 ns | **2.62M ops/s** |
| `text.normalizeSearch` (VI text) | 50,000 | **1,183.5 ns** | 1,198.5 ns | **845.0K ops/s** |
| `hash.crc32` (1KB UTF-8, Slicing-by-4) | 20,000 | **3,040.6 ns** | 3,705.7 ns | **328.9K ops/s** |
| `hash.crc32` (16KB binary, Slicing-by-4) | 2,000 | **37.0 µs** | 37.4 µs | **422.0 MB/s** |
| `lazy.registry.load` (cache hit) | 500 | **0.0003 ms** | 0.0005 ms | **3.33M ops/s** |
| `storage.fallback(idb->mem)` get | 500 | **0.0012 ms** | 0.0014 ms | **805.5K ops/s** |
| `storage.docStore(kvMeta)` put (1-PUT) | 500 | **0.0013 ms** | 0.0065 ms | **759.6K ops/s** |
| `storage.idb` put+get (mock IDB) | 500 | **0.0027 ms** | 0.0052 ms | **364.4K ops/s** |
| `codec.env(raw)` enc+dec (36 cities) | 500 | **0.0202 ms** | 0.0255 ms | **49.5K ops/s** |
| `http.signToken+verifyToken` (HMAC) | 200 | **0.0761 ms** | 0.1486 ms | **13.1K ops/s** |
| `codec.env(gzip)` enc+dec (36 cities) | 100 | **0.3749 ms** | 0.4678 ms | **2.67K ops/s** |

---

## Verification

```bash
npm test                                    # 164/164 unit, purity, .d.ts parity, and seeded fuzz/parity tests
tsc -p tsconfig.json --noEmit               # Strict checkJs + .d.ts type check (exit 0)
npm run bench                               # Module raw/gzip sizes + comparative statistical benchmarks
```

---

## License

Architected and developed by **Phong Võ** (`kzxl`). Released under the permissive **MIT License** ([LICENSE](LICENSE)).
