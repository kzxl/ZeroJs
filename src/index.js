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
export { createGraph, shortestPath, bfsBounded, hasCycle } from './graph/index.js';
export { RingDeque, LruTtlCache } from './collections/index.js';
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
  toHex,
  fromHex,
  toBase64Url,
  fromBase64Url,
  equalBytes,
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
  debounce,
  throttle,
} from './async/index.js';
export { ValidationError, v, safeParse, parse } from './validate/index.js';
export { createEventBus, createStore } from './events/index.js';
