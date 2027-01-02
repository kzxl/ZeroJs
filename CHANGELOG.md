# Changelog

All notable changes to `@kzxl/zerojs` are documented in this file.

## [0.8.0] - 2027-01-02

### Added
- **12 New Sovereign WinterCG-Pure Modules** (24 → **36 subpath modules**, 0 external dependencies):
  - **`@kzxl/zerojs/crypto`**: WebCrypto `aesGcmEncrypt`/`aesGcmDecrypt` (with optional `iv`/`aad`), `pbkdf2Derive`, `hkdfDerive`, `signJwt`/`decodeJwt`/`verifyJwt` (`HS256`/`ES256`, constant-time verify, `exp`/`nbf`/`iss`/`aud`, rejects `alg: none`), and RFC 6238 `totpGenerate`/`totpVerify`.
  - **`@kzxl/zerojs/id`**: Monotonic RFC 9562 `uuidV7`/`parseUuidV7`, monotonic Crockford Base32 `ulid`/`decodeUlidTime`, 64-bit `BigInt` `createSnowflake`, and unbiased bitmask-rejection `nanoid`.
  - **`@kzxl/zerojs/stream`**: `lineSplitTransform`, `sseParseStream` (WHATWG SSE client parser), `ndjsonParseStream`/`ndjsonStringifyStream`, `zeroWireDecodeStream`, `byteLimitTransform`, and `collectStreamBytes`.
  - **`@kzxl/zerojs/time`**: `parseDuration`/`formatDuration`, 5-field UTC `parseCron`/`matchesCron`/`nextCronDate` (`dow=7` & leap-year safe), `createFakeClock`, and `startOfDayUtc`/`addDaysUtc`/`diffDaysUtc`/`formatIsoDate`.
  - **`@kzxl/zerojs/csv`**: RFC 4180 `parseCsv` (BOM stripping, quotes, embedded newlines, `__proto__`-safe headers), `stringifyCsv` (BOM & formula-injection defense), and streaming `parseCsvStream`.
  - **`@kzxl/zerojs/net`**: `createReconnectSocket` (`RingDeque` offline queue, `calculateBackoff` reconnect, heartbeat) and bidirectional `createRpcPeer` (WebSocket/Worker/`MessagePort` compatible).
  - **`@kzxl/zerojs/sync`**: `compareHlc`/`createHlc`, state-based CRDTs (`createLwwMap`, `createPnCounter`, `createOrSet`), and delta-based `createUndoStack` (`codec.diffState`/`applyPatch`).
  - **`@kzxl/zerojs/i18n`**: Prototype-safe `createTranslator` (nested keys, `{param}` interpolation, plural rules, fallback locale) and zero-`Intl` `formatRelativeTime` (`vi`/`en`).
  - **`@kzxl/zerojs/expr`**: Safe Pratt-parser AST expression engine (`ExprError`, `compileExpr`, `evalExpr`) with zero dynamic code generation, short-circuit operators, whitelisted functions, blocked `__proto__`/`constructor`/`prototype`, and `maxDepth`/`maxNodes`/`maxOps` caps.
  - **`@kzxl/zerojs/signal`**: `lttbDownsample`, Welford `RollingStats`, in-place `fftRadix2`/`ifftRadix2`/`magnitudeSpectrum`, `Kalman1D`, `LowPassFilter`, and anti-windup `PidController`.
  - **`@kzxl/zerojs/noise`**: Deterministic `createNoise2D` (`simplex`/`perlin`/`value`), `fbm2D`, `worley2D`, and Bridson `poissonDisk2D`.
  - **`@kzxl/zerojs/ratelimit`**: Storage-backed `createSlidingWindowLimiter`, `createGcraLimiter` (Memory/KV compatible), and `rateLimitHeaders`.
- **Tests & Purity Guards**:
  - Added `test/crypto-id.test.js`, `test/stream-time.test.js`, `test/csv-i18n.test.js`, `test/net-sync.test.js`, `test/expr-ratelimit.test.js`, and `test/signal-noise.test.js` (**196/196 tests passing**).
  - Extended `test/purity.test.js` to forbid `eval(` and `new Function` across all `src/` modules and enforce determinism on `csv`, `i18n`, `expr`, `signal`, and `noise`.
  - Extended `test/vendor-mirror.test.js` to verify mirroring & dynamic imports for `crypto`, `stream`, `ratelimit`, `sync`, `noise`, and `net`.

## [0.7.0] - 2027-01-02

### Added
- **`@kzxl/zerojs/bytes`**: `timingSafeEqual(a, b)` constant-time `Uint8Array` comparison.
- **`@kzxl/zerojs/hash`**: WebCrypto `sha256(input)` and `sha256Hex(input)`.
- **`@kzxl/zerojs/collections`**: `onEvict(key, value, reason)` callback on `LruTtlCache` covering `'evict'`, `'expire'`, `'delete'`, and `'clear'`.
- **`@kzxl/zerojs/storage`**: `list()`, `listAll()`, and `clear()` on `createIndexedDbBackend`; optional runtime failover (`failOverOnError`) and forwarded optional methods on `createFallbackBackend`.
- **Tests & CI**:
  - `test/v07-upgrades.test.js` covering all v0.7.0 security, correctness, and feature upgrades.
  - Upgraded `test/dts-parity.test.js` to **two-way** parity verification (runtime -> `.d.ts` and `.d.ts` value exports -> runtime).
  - Added `npm run typecheck` (`tsc -p tsconfig.json --noEmit`) to `package.json` and `.github/workflows/ci.yml`.

### Security & Fixes
- **`validate`**: `defineSafe` guard against `__proto__` mutation in `v.record`/`v.object`; `Object.hasOwn` checks in `v.object` and `v.discriminatedUnion` (prevents `{ type: 'toString' }` crashes); reset `lastIndex` for `/g` and `/y` regexes.
- **`codec`**: `decodeSnapshot` bounds/limit guards (`maxDepth`, `maxStrings`, `maxElements`, `reader.remaining`) against OOM/stack DoS; cycle detection in `encodeSnapshot`; `Object.hasOwn` + `__proto__` safety in `applyPatch`.
- **`http`**: CRLF/`;` validation on cookie attributes and finite `maxAge` in `serializeCookie`; streaming byte-limit enforcement (`request.body.getReader()`) in `readJsonBody`; trie backtracking and multi-name param support in `createRouter`; `#fragment` stripping and `__proto__` safety in `parseQuery`; `withEtag` `undefined` body and GET/HEAD-only `304`; decoupled per-caller `AbortSignal` in `createJsonClient` `dedupeGet`; `timingSafeEqual` and reused fatal `TextDecoder` in `verifyToken`.
- **`log`**: Redact `fields`/`child()` metadata and prevent spoofing `ts`/`level`/`name`/`msg`; safe `__proto__` handling, `Error.code` redaction, conditional `Error.cause` inclusion; cycle/BigInt-safe default sink serializer.
- **`bytes` / `wire` / `math` / `rng`**: Overlong zero-padded varuint rejection in `readVarUint`; slice bounds checks in `wire` (`updateCrc16`, `crc16`, `decodeInto`); `scalePermille` BigInt boundary guard near `MAX_SAFE_INTEGER` and integer-bound `clampInt`; finite weight check in `pickWeightedWith` and `0X`/numeric `SplitMix64.setState`.
- **`collections` / `graph` / `ecs` / `table` / `search` / `spatial` / `geom` / `text` / `color` / `events`**:
  - Power-of-2 backing capacity invariant and bounds checks in `RingDeque`, finite `maxSize` guard in `LruTtlCache`, `initialSize` clamping in `ObjectPool`.
  - Fixed `bfsBounded` depth initialization for `start !== 0`, `aStar` `NaN` heuristic guard, scratch size validation, and transitive code-unit `compareIds`.
  - `StateMachine.send` `Object.hasOwn` guard against prototype methods (`'toString'`); `FixedStep` `stepMs` & `NaN` guards.
  - Strict transitive `NaN`/nullish ordering in `table.sortIndices` and `rowHeight` guard in `table.virtualWindow`.
  - Removed dead `t:`/`g:` postings and pruned empty `BitSet`s in `search`; applied `field.weight`, filtered `score === 0` docs, and made `update()` atomic.
  - `SpatialHash.nearest` negative-radius rejection and concentric cell-ring expansion; finite query bounds in `SpatialHash`/`Quadtree`.
  - `smoothstep` reversed edges, `createViewport` `zoom > 0` check & zero-alloc `isRectVisible`, `createCamera2D.step` `dt` guard.
  - `formatBytes` sub-byte clamping (`0.5 B`), `slugify` `$`-safe replacement and hoisted regexes, `lerpRgba`/`hslToRgb` `NaN` guards, `EventBus` re-entrant `once+clear+on` fix.
- **`resilience` / `async` / `lazy` / `storage`**:
  - `withTimeout` late-rejection guard and 32-bit timer cap; `retry` `attempts >= 1`; `CircuitBreaker` half-open in-flight cap; `TokenBucket` negative/`> capacity` checks; `Semaphore.release` cap; `debounce` leading throw recovery; `throttle` injectable `now`.
  - `createIdlePrefetcher` per-item `cancelled` flag (fixes cancel+re-enqueue); `createLazyRegistry` `dispose` on LRU/TTL/clear, `unregister` epoch guard, and `undefined` cache-hit support; `createResourceLoader` decoupled per-caller `AbortSignal` and `undefined` cache-hit support.
  - `createWebStorageBackend` non-quota `put()` fallback; `createKvBackend` `listComplete` support; `createIndexedDbBackend` `close()` vs pending `open()` race guard; `createDocumentStore` numeric epoch-ms `coalesceMs`; `writeEnvelope` reserved-key protection and `readEnvelope` integer version validation.

### Changed / Refactored
- Split monolith `src/http/index.js` into `server.js`, `auth.js`, and `client.js`, and `src/storage/index.js` into `backends.js`, `document-store.js`, and `envelope.js`, with thin `index.js` barrels.
- Upgraded `scripts/vendor-mirror.mjs` to flatten intra-module sibling imports (`<mod>--<file>.js`) in a single regex pass.
- Improved `.d.ts` precision across `result` (type predicates & option overloads), `validate` (`v.object` optional keys, mutable `v.tuple`), `table` (generic `ColumnTable<S>`), `http` (`JsonRequestOptions`, generic `Router`, `Middleware`), `codec` (`decodePatch`), `graph` (optional `aStar` heuristic), `events` (optional `void`/`undefined` emit), `bytes` (`RandomFallback`), `lazy` (`Partial<Record<...>>`), and `storage`.

### Performance
- Zero-copy `ByteReader.readVarUint()` / `readUtf8()` reduced `codec` 36-city round-trip from **94.8 µs** to **60.2 µs** (**1.58x faster**).
- Single-pass ASCII Slicing-by-4 loop in `hash.updateCrc32` (**437.7 MB/s** on 16KB binary).
- Eliminated dead `t:`/`g:` postings in `search` (`66.23x` faster than linear filter).
- Concentric cell-ring expansion in `SpatialHash.nearest` (**482.9 ns**, **2.07M ops/s** on 2k entities).
- Zero-copy `wire.decode`, scratch frame reuse in `wire.streamSync`, inlined `SoATable` handle unpack & cached column list, fast-path single-listener dispatch in `EventBus`/`Store`/`StateMachine`, and in-place array append in `http.parseQuery`.

## [0.6.0] - 2026-12-31

### Added
- **`@kzxl/zerojs/storage`**:
  - `createIndexedDbBackend({ indexedDB, dbName, storeName, version, quotaMessage })` with lazy open, error/blocked recovery, `onclose`/`onversionchange` reconnect handling, and `QuotaExceededError` mapping to `ZeroError('storage.quota', ..., { status: 507 })`.
  - `createFallbackBackend(backends)` for ordered backend probing and transparent degradation.
  - `migrateBackend({ from, to, keys, markerKey, deleteSource })` for idempotent one-time migrations.
  - Native KV metadata/TTL/pagination support (`put(key, value, { metadata, expiration, expirationTtl })`, `hasMetadata`, `getWithMetadata`, `list`, `listAll`) on `createKvBackend` and `createMemoryBackend`.
  - `createDocumentStore({ useBackendMetadata, keyPrefix, toMetadata, fromMetadata })` enabling single-PUT saves and index-free listing when backed by metadata-capable stores.
- **`@kzxl/zerojs/hash`**:
  - IEEE 802.3 CRC-32 (`CRC32_TABLE`, `updateCrc32`, `crc32`, `crc32Hex`, `createCrc32`) with Slicing-by-4 acceleration and allocation-free ASCII string hashing.
- **`@kzxl/zerojs/codec`**:
  - Bounded gzip helpers (`gzipBytes`, `gunzipBytes` with incremental `maxBytes` zip-bomb defense).
  - 18-byte little-endian binary envelope (`BINARY_ENVELOPE_HEADER_SIZE`, `BINARY_ENVELOPE_FLAG_GZIP`, `isBinaryEnvelope`, `encodeBinaryEnvelope`, `decodeBinaryEnvelope`) with CRC-32 verification and strict `Math.min(rawLength, maxRawBytes)` decompression capping.
- **`@kzxl/zerojs/http`**:
  - WebCrypto HMAC-SHA256 signed tokens (`hmacSha256`, `signToken`, `verifyToken` with constant-time comparison).
  - Conditional HTTP helpers (`computeEtag`, `withEtag` with RFC 9110 weak/strong `If-None-Match` and `304 Not Modified`).
  - `createJsonClient` composing `withTimeout`, `retry`, `CircuitBreaker`, `SingleFlight` GET deduplication, and structured `HttpError` decoding.
- **`@kzxl/zerojs/rng`**:
  - Non-mutating `clone()` and deterministic `fork(salt)` sub-stream generators on both `createMulberry32` and `createSplitMix64`.
- **`@kzxl/zerojs/text`**:
  - `formatIntSafe`, `formatCompact` (with safe exponential fallback for `abs >= 1e21`), and `normalizeSearch`.
- **`@kzxl/zerojs/bytes`**:
  - Optional caller-supplied `{ fallback }` for `randomBytes`, `randomHex`, `randomUint32`, and `randomId` when Web Crypto is unavailable.
- **`@kzxl/zerojs/result`**:
  - Backwards-compatible `ZeroError(code, message, { status, cause, meta, detail })` options object; `errFrom` preserves numeric `status`.
- **`@kzxl/zerojs/lazy`**:
  - Lazy loading, LRU/SingleFlight registry, idle prefetcher, TTL resource loader, and virtual window helpers (`createLazy`, `createLazyRegistry`, `createIdlePrefetcher`, `createResourceLoader`, `computeVirtualWindow`).
- **`scripts/vendor-mirror.mjs`**:
  - `prune: true` stale-file cleanup via `fs.unlink` and `buildImportMap({ prefix, modules, version })`.
- **Tests & Tooling**:
  - `test/dts-parity.test.js` asserting runtime export parity against co-located `.d.ts` declarations across all package export subpaths.

### Performance
- Upgraded CRC-32 byte loop to **Slicing-by-4** (`CRC32_T0..T3`).
- Converted `encodeSnapshot` to **1-pass encoding** and pre-allocated arrays in `decodeSnapshot` while preserving `ZC` v1 wire-format compatibility.
