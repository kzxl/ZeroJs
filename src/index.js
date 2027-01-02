// @ts-check

export * as result from './result/index.js';
export * as math from './math/index.js';
export * as rng from './rng/index.js';
export * as graph from './graph/index.js';
export * as collections from './collections/index.js';
export * as wire from './wire/index.js';
export * as bytes from './bytes/index.js';
export * as resilience from './resilience/index.js';
export * as async from './async/index.js';
export * as validate from './validate/index.js';
export * as events from './events/index.js';
export * as hash from './hash/index.js';
export * as http from './http/index.js';
export * as geom from './geom/index.js';
export * as ecs from './ecs/index.js';
export * as text from './text/index.js';
export * as log from './log/index.js';
export * as spatial from './spatial/index.js';
export * as color from './color/index.js';
export * as codec from './codec/index.js';
export * as search from './search/index.js';
export * as table from './table/index.js';
export * as storage from './storage/index.js';
export * as lazy from './lazy/index.js';
export * as crypto from './crypto/index.js';
export * as id from './id/index.js';
export * as stream from './stream/index.js';
export * as time from './time/index.js';
export * as csv from './csv/index.js';
export * as net from './net/index.js';
export * as sync from './sync/index.js';
export * as i18n from './i18n/index.js';
export * as expr from './expr/index.js';
export * as signal from './signal/index.js';
export * as noise from './noise/index.js';
export * as ratelimit from './ratelimit/index.js';

export { ZeroError, ok, err, errFrom, isOk, isErr, unwrap, unwrapOr } from './result/index.js';
export {
  clamp,
  clampInt,
  assertSafeInt,
  addSafe,
  subSafe,
  mulSafe,
  divFloor,
  scalePermille,
  toDayIndex360,
  fromDayIndex360,
  addDays360,
} from './math/index.js';
export { createMulberry32, createSplitMix64 } from './rng/index.js';
export {
  createGraph,
  createPathScratch,
  shortestPath,
  aStar,
  bfsBounded,
  hasCycle,
  topologicalSort,
  connectedComponents,
} from './graph/index.js';
export { RingDeque, LruTtlCache, BinaryHeap, BitSet, ObjectPool } from './collections/index.js';
export {
  SOF0,
  SOF1,
  HEADER_SIZE,
  CRC_SIZE,
  MAX_PAYLOAD,
  MIN_FRAME_SIZE,
  MAX_FRAME_SIZE,
  ZeroWireError,
  CRC16_TABLE,
  updateCrc16,
  crc16,
  encodedSize,
  encodeInto,
  encode,
  decodeInto,
  decode,
  streamSync,
} from './wire/index.js';
export {
  randomBytes,
  randomHex,
  randomUint32,
  randomId,
  toHex,
  fromHex,
  toBase64Url,
  fromBase64Url,
  equalBytes,
  timingSafeEqual,
  concatBytes,
  writeVarUint,
  readVarUint,
  ByteWriter,
  ByteReader,
} from './bytes/index.js';
export {
  calculateBackoff,
  sleep,
  withTimeout,
  retry,
  CircuitBreaker,
  TokenBucket,
} from './resilience/index.js';
export {
  createDeferred,
  Semaphore,
  mapConcurrent,
  SingleFlight,
  KeyedMutex,
  debounce,
  throttle,
} from './async/index.js';
export { ValidationError, v, safeParse, parse } from './validate/index.js';
export { createEventBus, createStore } from './events/index.js';
export {
  CRC32_TABLE,
  updateCrc32,
  crc32,
  crc32Hex,
  createCrc32,
  fnv1a32,
  fnv1a64,
  fnv1a64Hex,
  createFnv1a32,
  createFnv1a64,
  stableStringify,
  hashCanonical,
  hashCanonical32,
  sha256,
  sha256Hex,
} from './hash/index.js';
export {
  HttpError,
  parseCookies,
  serializeCookie,
  parseQuery,
  withHeaders,
  withCors,
  formatSseEvent,
  composeMiddleware,
  jsonResponse,
  errorResponse,
  readJsonBody,
  createRouter,
  hmacSha256,
  signToken,
  verifyToken,
  computeEtag,
  withEtag,
  createJsonClient,
} from './http/index.js';
export {
  vec2,
  dist2,
  dist,
  lerp,
  invLerp,
  clamp01,
  smoothstep,
  rectContains,
  rectIntersects,
  expandRect,
  createViewport,
  createCamera2D,
  sampleCatmullRom,
  catmullRomSvgPath,
  worldToIso,
  isoToWorld,
  isoDepthKey,
  isoTileBounds,
} from './geom/index.js';
export { createSoATable, createFixedStep, createStateMachine } from './ecs/index.js';
export {
  stripDiacritics,
  slugify,
  formatInt,
  formatIntSafe,
  formatCompact,
  normalizeSearch,
  formatBytes,
  fuzzyScore,
  escapeHtml,
  truncate,
} from './text/index.js';
export {
  LOG_LEVELS,
  DEFAULT_REDACT_KEYS,
  redactObject,
  createMemorySink,
  createLogger,
} from './log/index.js';
export { createSpatialHash, createQuadtree } from './spatial/index.js';
export {
  packRgba,
  unpackRgba,
  packAbgr,
  rgbaToAbgr,
  abgrToRgba,
  parseHexColor,
  toHexColor,
  lerpRgba,
  blendOver,
  premultiplyRgba,
  rgbToHsl,
  hslToRgb,
  relativeLuminance,
  contrastRatio,
  meetsWcagAA,
} from './color/index.js';
export {
  BINARY_ENVELOPE_HEADER_SIZE,
  BINARY_ENVELOPE_FLAG_GZIP,
  gzipBytes,
  gunzipBytes,
  isBinaryEnvelope,
  encodeBinaryEnvelope,
  decodeBinaryEnvelope,
  encodeSnapshot,
  decodeSnapshot,
  diffState,
  applyPatch,
  encodePatch,
  decodePatch,
} from './codec/index.js';
export { createSearchIndex } from './search/index.js';
export { createColumnTable } from './table/index.js';
export {
  createMemoryBackend,
  createWebStorageBackend,
  createKvBackend,
  createIndexedDbBackend,
  createFallbackBackend,
  migrateBackend,
  createDocumentStore,
  writeEnvelope,
  readEnvelope,
} from './storage/index.js';
export {
  createLazy,
  createLazyRegistry,
  createIdlePrefetcher,
  createResourceLoader,
  computeVirtualWindow,
} from './lazy/index.js';
export {
  aesGcmEncrypt,
  aesGcmDecrypt,
  pbkdf2Derive,
  hkdfDerive,
  signJwt,
  decodeJwt,
  verifyJwt,
  totpGenerate,
  totpVerify,
} from './crypto/index.js';
export {
  uuidV7,
  parseUuidV7,
  ulid,
  decodeUlidTime,
  createSnowflake,
  nanoid,
} from './id/index.js';
export {
  lineSplitTransform,
  sseParseStream,
  ndjsonParseStream,
  ndjsonStringifyStream,
  zeroWireDecodeStream,
  byteLimitTransform,
  collectStreamBytes,
} from './stream/index.js';
export {
  parseDuration,
  formatDuration,
  parseCron,
  matchesCron,
  nextCronDate,
  createFakeClock,
  startOfDayUtc,
  addDaysUtc,
  diffDaysUtc,
  formatIsoDate,
} from './time/index.js';
export { parseCsv, stringifyCsv, parseCsvStream } from './csv/index.js';
export { createReconnectSocket, createRpcPeer } from './net/index.js';
export {
  compareHlc,
  createHlc,
  createLwwMap,
  createPnCounter,
  createOrSet,
  createUndoStack,
} from './sync/index.js';
export { createTranslator, formatRelativeTime } from './i18n/index.js';
export { ExprError, compileExpr, evalExpr } from './expr/index.js';
export {
  lttbDownsample,
  RollingStats,
  fftRadix2,
  ifftRadix2,
  magnitudeSpectrum,
  Kalman1D,
  LowPassFilter,
  PidController,
} from './signal/index.js';
export { createNoise2D, fbm2D, worley2D, poissonDisk2D } from './noise/index.js';
export {
  createSlidingWindowLimiter,
  createGcraLimiter,
  rateLimitHeaders,
} from './ratelimit/index.js';
