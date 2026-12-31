# Changelog

All notable changes to `@kzxl/zerojs` are documented in this file.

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
