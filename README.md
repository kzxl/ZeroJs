# ZeroJs

[![CI](https://github.com/kzxl/ZeroJs/actions/workflows/ci.yml/badge.svg)](https://github.com/kzxl/ZeroJs/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-v0.8.0-F7DF1E.svg)](https://github.com/kzxl/ZeroJs/releases/tag/v0.8.0)

**Sovereign, Zero-Dependency, WinterCG-Pure ES2022 JavaScript Tier (`github.com/kzxl/ZeroJs` · `@kzxl/zerojs`)** within **`ZeroUniverse`**.

Built with **Pure ES2022 ESM + `// @ts-check` JSDoc + co-located `.d.ts`**: zero external runtime dependencies, zero build step, zero `node:*` / DOM / `Buffer` / `process` / `Math.random()` / `eval` / `new Function` inside `src/`. Verified by **196/196 `node --test` tests** (including two-way `.d.ts` runtime export parity across all 37 export entries, purity, multi-file vendor-mirror import checks, and seeded differential fuzz suites), **strict `tsc --noEmit`**, and **GitHub Actions CI** across Node 20/22.

---

## Modular Architecture (36 Subpath Modules — 100.4 KiB Gzip Total)

| Subpath | Raw | Gzip (L9) | Key Exports |
| :--- | ---: | ---: | :--- |
| `@kzxl/zerojs/result` | 3,613 B | 1,102 B | `ZeroError` (`status`/`cause`/`meta`/`detail` options), `ok`, `err`, `errFrom`, `isOk`/`isErr` (type predicates), `unwrap`, `unwrapOr` |
| `@kzxl/zerojs/math` | 3,172 B | 949 B | `clamp`, `clampInt`, `assertSafeInt`, `addSafe`, `subSafe`, `mulSafe`, `divFloor`, `scalePermille` (BigInt boundary-safe), `toDayIndex360`, `fromDayIndex360`, `addDays360` |
| `@kzxl/zerojs/rng` | 7,572 B | 2,163 B | `createMulberry32`, `createSplitMix64` (hex `0x`/`0X` + numeric state), `clone()`, `fork(salt)`, `chance`, `pickWeighted` |
| `@kzxl/zerojs/graph` | 14,393 B | 3,377 B | `createGraph`, `createPathScratch` (bounds-checked), `shortestPath`, `aStar` (optional heuristic, `NaN`-safe), `bfsBounded`, `hasCycle`, `topologicalSort`, `connectedComponents` |
| `@kzxl/zerojs/collections` | 9,906 B | 2,739 B | `RingDeque` (strict power-of-2 ring), `LruTtlCache` (`onEvict` callback), `BinaryHeap`, `BitSet` (SWAR popcount), `ObjectPool` |
| `@kzxl/zerojs/wire` | 7,405 B | 1,869 B | `ZeroWire` binary framing (`0xAA 0x55`, CRC16-CCITT `0x1021`/`0xFFFF` LE, `crc16([]) === 0`), bounds-checked `encodeInto`/`decodeInto`, zero-copy `decode`, `streamSync` |
| `@kzxl/zerojs/bytes` | 15,405 B | 3,691 B | `timingSafeEqual`, `randomBytes`/`randomHex`/`randomUint32`/`randomId`, `toHex`/`fromHex`, `toBase64Url`/`fromBase64Url`, `equalBytes`, `concatBytes`, canonical LEB128 varint, zero-copy `ByteWriter`/`ByteReader` |
| `@kzxl/zerojs/resilience` | 8,064 B | 2,304 B | `calculateBackoff`, `sleep` (32-bit timer clamp), `withTimeout` (late-rejection safe), `retry`, `CircuitBreaker` (half-open in-flight cap), `TokenBucket` |
| `@kzxl/zerojs/async` | 4,931 B | 1,624 B | `createDeferred`, `Semaphore` (over-release safe), `mapConcurrent`, `SingleFlight`, `KeyedMutex`, `debounce`, `throttle` (injectable `now`) |
| `@kzxl/zerojs/validate` | 10,187 B | 2,548 B | `ValidationError`, `v.*` + `v.coerce.*`, `transform`, `discriminatedUnion`, `tuple`, `uuid`/`email`/`isoDate`, `__proto__`-safe `object`/`record`, TS `Infer<S>` (optional keys) |
| `@kzxl/zerojs/events` | 3,768 B | 998 B | `createEventBus` (re-entrancy safe + single-listener fast path), `createStore` (`Object.is` dedup + `select`) |
| `@kzxl/zerojs/hash` | 12,776 B | 3,092 B | WebCrypto `sha256`/`sha256Hex`, single-pass ASCII Slicing-by-4 IEEE CRC-32 (`CRC32_TABLE`, `updateCrc32`, `crc32`, `crc32Hex`, `createCrc32`), `fnv1a32`/`64`/`64Hex`, streaming `createFnv1a32`/`64`, `hashCanonical`/`hashCanonical32`, `stableStringify` |
| `@kzxl/zerojs/http` | 26,282 B | 7,174 B | Split `server.js`/`auth.js`/`client.js`: `HttpError`, backtracking `createRouter`, streaming byte-limited `readJsonBody`, CRLF-safe cookies, `hmacSha256`, `signToken`/`verifyToken` (`timingSafeEqual`), `computeEtag`/`withEtag`, `createJsonClient` (decoupled per-caller abort) |
| `@kzxl/zerojs/geom` | 12,717 B | 3,379 B | `vec2`, `dist*`, `lerp`/`smoothstep`, `rect*`, `createViewport` (zero-alloc `isRectVisible`), `createCamera2D`, `sampleCatmullRom`, `catmullRomSvgPath`, `worldToIso`, `isoToWorld`, `isoDepthKey`, `isoTileBounds` |
| `@kzxl/zerojs/ecs` | 4,726 B | 1,572 B | `createSoATable` (inlined handle unpack, cached columns), `createFixedStep`, `createStateMachine` (own-property transition guard) |
| `@kzxl/zerojs/text` | 7,008 B | 2,438 B | `stripDiacritics` (Vietnamese), `normalizeSearch`, `slugify` (`$`-safe), `formatInt`/`formatIntSafe`/`formatCompact`, `formatBytes` (sub-byte safe), `fuzzyScore`, `escapeHtml`, `truncate` |
| `@kzxl/zerojs/log` | 5,387 B | 1,894 B | `LOG_LEVELS`, `redactObject` (`Error.cause`, `__proto__`-safe), `createMemorySink`, `createLogger` (redacts `fields`/`child`, non-spoofable metadata, cycle/BigInt-safe default sink) |
| `@kzxl/zerojs/spatial` | 16,428 B | 3,764 B | `createSpatialHash` (ring-expansion `nearest`, finite bounds), `createQuadtree` (direct AABB & circle-AABB culling) |
| `@kzxl/zerojs/color` | 9,024 B | 2,612 B | Zero-alloc packed u32 `packRgba`/`packAbgr`/`rgbaToAbgr`/`blendOver`/`lerpRgba`/`premultiplyRgba`, hex parse/format, HSL (`NaN`-safe), WCAG 2.1 LUT `relativeLuminance`/`contrastRatio`/`meetsWcagAA` |
| `@kzxl/zerojs/codec` | 15,193 B | 3,935 B | Bounded `gzipBytes`/`gunzipBytes`, 18-byte binary envelope, 1-pass `encodeSnapshot` (cycle guard) / `decodeSnapshot` (`maxDepth`/`maxStrings`/`maxElements`), `diffState`/`applyPatch` (`__proto__`-safe)/`encodePatch`/`decodePatch` |
| `@kzxl/zerojs/search` | 8,304 B | 2,423 B | `createSearchIndex` (Vietnamese prefix `BitSet` postings, empty-posting cleanup, weighted fields, atomic `update()`, drops `score: 0`) |
| `@kzxl/zerojs/table` | 7,783 B | 2,230 B | Generic `createColumnTable<S>` (TypedArray columns, chained `filterIndices`, radix `sortIndices`, `NaN`-safe float/string order, `virtualWindow`) |
| `@kzxl/zerojs/storage` | 34,290 B | 8,056 B | Split `backends.js`/`document-store.js`/`envelope.js`: `createMemoryBackend`, `createWebStorageBackend`, `createKvBackend`, `createIndexedDbBackend` (`list`/`listAll`/`clear` + close-race guard), `createFallbackBackend` (runtime failover), `migrateBackend`, `createDocumentStore`, `writeEnvelope`/`readEnvelope` |
| `@kzxl/zerojs/lazy` | 15,359 B | 4,070 B | `createLazy`, `createLazyRegistry` (`dispose` on LRU/TTL/clear, `unregister` epoch guard, `undefined` hits), `createIdlePrefetcher` (per-item cancel), `createResourceLoader` (decoupled abort), `computeVirtualWindow` |
| `@kzxl/zerojs/crypto` | 15,757 B | 4,232 B | `aesGcmEncrypt`/`Decrypt`, `pbkdf2Derive`, `hkdfDerive`, `signJwt`/`decodeJwt`/`verifyJwt` (`HS256`/`ES256`), RFC 6238 `totpGenerate`/`totpVerify` |
| `@kzxl/zerojs/id` | 7,362 B | 2,511 B | Monotonic `uuidV7`/`parseUuidV7`, monotonic `ulid`/`decodeUlidTime`, 64-bit `createSnowflake`, unbiased `nanoid` |
| `@kzxl/zerojs/stream` | 9,324 B | 2,280 B | `lineSplitTransform`, `sseParseStream`, `ndjsonParseStream`/`StringifyStream`, `zeroWireDecodeStream`, `byteLimitTransform`, `collectStreamBytes` |
| `@kzxl/zerojs/time` | 8,696 B | 2,800 B | `parseDuration`/`formatDuration`, `parseCron`/`matchesCron`/`nextCronDate`, `createFakeClock`, `startOfDayUtc`/`addDaysUtc`/`diffDaysUtc`/`formatIsoDate` |
| `@kzxl/zerojs/csv` | 7,802 B | 2,272 B | RFC 4180 `parseCsv`, `stringifyCsv` (BOM + formula neutralization), `parseCsvStream` |
| `@kzxl/zerojs/net` | 11,415 B | 3,231 B | `createReconnectSocket` (offline queue + backoff + heartbeat), `createRpcPeer` (bidirectional WS/Worker/`MessagePort` RPC) |
| `@kzxl/zerojs/sync` | 10,642 B | 2,832 B | `compareHlc`/`createHlc`, `createLwwMap`, `createPnCounter`, `createOrSet`, delta `createUndoStack` |
| `@kzxl/zerojs/i18n` | 5,949 B | 2,160 B | Prototype-safe `createTranslator` (interpolation, plurals, fallback), `formatRelativeTime` (`vi`/`en`) |
| `@kzxl/zerojs/expr` | 13,726 B | 3,375 B | `ExprError`, safe AST `compileExpr`/`evalExpr` (no dynamic codegen, short-circuit, op/depth caps, blocked `__proto__`/`constructor`) |
| `@kzxl/zerojs/signal` | 9,134 B | 2,773 B | `lttbDownsample`, Welford `RollingStats`, `fftRadix2`/`ifftRadix2`/`magnitudeSpectrum`, `Kalman1D`, `LowPassFilter`, `PidController` |
| `@kzxl/zerojs/noise` | 7,705 B | 2,613 B | Deterministic `createNoise2D` (`simplex`/`perlin`/`value`), `fbm2D`, `worley2D`, Bridson `poissonDisk2D` |
| `@kzxl/zerojs/ratelimit` | 6,147 B | 1,730 B | Storage-backed `createSlidingWindowLimiter`, `createGcraLimiter`, `rateLimitHeaders` |

**Total:** **377,352 B raw / 102,812 B gzip** across all `.js` files (`"sideEffects": false`, tree-shakeable per subpath).

---

## Multi-Sample Statistical Benchmarks (Node `v26.13.0`, 5 samples/bench)

### Comparative Benchmarks (ZeroJs vs Baseline)

| Comparison | ZeroJs Median | ZeroJs p95 | Baseline Median | Speedup / Ratio |
| :--- | ---: | ---: | ---: | ---: |
| `text.formatInt` vs `toLocaleString('vi-VN')` | **87.8 ns** | 106.5 ns | 26,599.0 ns | **302.95x faster** |
| `search.SearchIndex` vs linear `stripDiacritics` filter (2k VI docs) | **38.2 µs** | 40.4 µs | 2,454.6 µs | **64.23x faster** |
| `table.sortIndices` (radix `i32`) vs `Array.sort` (10k rows) | **204.1 µs** | 206.6 µs | 2,110.2 µs | **10.34x faster** |
| `collections.RingDeque` vs `Array.push+shift` (1k cycle) | **7.07 µs** | 14.7 µs | 67.5 µs | **9.55x faster** |
| `spatial.SpatialHash.queryRadius` vs brute force (2k entities) | **402.8 ns** | 674.4 ns | 3,489.8 ns | **8.66x faster** |
| `graph.shortestPath` (scratch) vs fresh alloc (36N/60E) | **1,474.1 ns** | 1,826.7 ns | 3,784.8 ns | **2.57x faster** |
| `color.blendOver` (10k packed u32) vs `{r,g,b,a}` object blend | **124.1 µs** | 125.5 µs | 215.6 µs | **1.74x faster** |
| `codec` encode+decode vs native C++ JSON (36-city save) | **63.4 µs** | 63.9 µs | 18.0 µs | **0.28x CPU** / **2.80x smaller** |

- **Codec Payload Sizes (36-city save):** `encodeSnapshot` = **1,395 B** vs UTF-8 JSON **3,911 B** (**64.3% smaller, 2.80x ratio**). `encodeBinaryEnvelope` (gzip) = **596 B** vs JSON **3,911 B** (**84.8% smaller, 6.56x ratio**).

### v0.8.0 Expansion Benchmarks (12 New Modules)

| Benchmark | Iterations | Median | p95 | Throughput |
| :--- | ---: | ---: | ---: | ---: |
| `noise.simplex2D` | 200,000 | **42.2 ns** | 42.8 ns | **23.71M ops/s** |
| `expr.compiled.evaluate` (no eval) | 100,000 | **263.5 ns** | 268.9 ns | **3.79M ops/s** |
| `id.ulid` (monotonic) | 50,000 | **415.7 ns** | 454.8 ns | **2.41M ops/s** |
| `id.uuidV7` (monotonic) | 50,000 | **1,405.4 ns** | 1,543.8 ns | **711.6K ops/s** |
| `time.nextCronDate` (weekday 9h) | 20,000 | **1,600.2 ns** | 1,716.9 ns | **624.9K ops/s** |
| `signal.fftRadix2` (256 pts) | 5,000 | **5.18 µs** | 5.20 µs | **192.9K ops/s** |
| `csv.parseCsv` (100 rows, headers) | 1,000 | **36.9 µs** | 42.1 µs | **27.1K ops/s** |
| `signal.lttbDownsample` (10k→200) | 200 | **60.7 µs** | 61.4 µs | **16.5K ops/s** |
| `ratelimit.gcra.check` (memory) | 500 | **0.0015 ms** | 0.0029 ms | **681.9K ops/s** |
| `crypto.aesGcm` enc+dec (1KB) | 200 | **0.0733 ms** | 0.0939 ms | **13.6K ops/s** |
| `crypto.signJwt+verifyJwt` (HS256) | 200 | **0.0853 ms** | 0.0865 ms | **11.7K ops/s** |

### v0.7.0 Key Sync & Async Benchmarks

| Benchmark | Iterations | Median | p95 | Throughput |
| :--- | ---: | ---: | ---: | ---: |
| `lazy.computeVirtualWindow` (10k) | 200,000 | **15.9 ns** | 21.6 ns | **62.76M ops/s** |
| `bytes.timingSafeEqual` (32B) | 200,000 | **48.4 ns** | 53.2 ns | **20.66M ops/s** |
| `text.formatIntSafe` (`1250000`) | 200,000 | **62.6 ns** | 69.0 ns | **15.97M ops/s** |
| `rng.mulberry32.clone()` | 200,000 | **88.1 ns** | 112.0 ns | **11.35M ops/s** |
| `spatial.nearest` (2k entities, ring expansion) | 50,000 | **482.9 ns** | 558.7 ns | **2.07M ops/s** |
| `hash.crc32` (1KB UTF-8, single-pass ASCII) | 20,000 | **2,896.3 ns** | 3,459.8 ns | **345.3K ops/s** |
| `hash.crc32` (16KB binary, Slicing-by-4) | 2,000 | **35.7 µs** | 36.0 µs | **437.7 MB/s** |
| `search.add` (50 VI docs, prefix-only) | 200 | **327.2 µs** | 380.4 µs | **3.06K ops/s** |
| `lazy.registry.load` (cache hit) | 500 | **0.0003 ms** | 0.0006 ms | **2.97M ops/s** |
| `storage.docStore(kvMeta)` put (1-PUT) | 500 | **0.0012 ms** | 0.0087 ms | **808.8K ops/s** |
| `storage.fallback(idb->mem)` get | 500 | **0.0013 ms** | 0.0015 ms | **779.4K ops/s** |
| `storage.idb` put+get (mock IDB) | 500 | **0.0024 ms** | 0.0035 ms | **420.0K ops/s** |
| `codec.env(raw)` enc+dec (36 cities) | 500 | **0.0171 ms** | 0.0211 ms | **58.5K ops/s** |
| `hash.sha256Hex` (1KB UTF-8, WebCrypto) | 500 | **0.0280 ms** | 0.0291 ms | **35.7K ops/s** |
| `http.signToken+verifyToken` (HMAC) | 200 | **0.0699 ms** | 0.1037 ms | **14.3K ops/s** |
| `codec.env(gzip)` enc+dec (36 cities) | 100 | **0.3774 ms** | 0.4884 ms | **2.65K ops/s** |

---

## Verification

```bash
npm test            # 196/196 unit, purity, two-way .d.ts parity, vendor-mirror & seeded fuzz tests
npm run typecheck   # Strict checkJs + .d.ts type check via tsc --noEmit (exit 0)
npm run bench       # Module raw/gzip sizes + comparative statistical benchmarks
```

---

## License

Architected and developed by **Phong Võ** (`kzxl`). Released under the permissive **MIT License** ([LICENSE](LICENSE)).
