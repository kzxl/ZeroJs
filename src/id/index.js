// @ts-check
import { fromHex, randomBytes, toHex } from '../bytes/index.js';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CROCKFORD_MAP = new Int8Array(128).fill(-1);
for (let i = 0; i < CROCKFORD.length; i += 1) {
  CROCKFORD_MAP[CROCKFORD.charCodeAt(i)] = i;
  CROCKFORD_MAP[CROCKFORD.toLowerCase().charCodeAt(i)] = i;
}
const UUID_V7_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DEFAULT_NANOID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';

let lastUuidMs = -1;
let lastUuidSeq = 0;

/**
 * Generates an RFC 9562 monotonic UUIDv7 string.
 * @param {{ now?: () => number, random?: (length: number) => Uint8Array }} [options]
 * @returns {string}
 */
export function uuidV7({ now = () => Date.now(), random = randomBytes } = {}) {
  let ms = Math.floor(now());
  if (!Number.isFinite(ms) || ms < 0) throw new RangeError('Invalid timestamp for uuidV7');
  const bytes = new Uint8Array(16);
  const rnd = random(10);
  if (rnd.length < 10) throw new RangeError('random() must return at least 10 bytes');

  if (ms === lastUuidMs) {
    lastUuidSeq = (lastUuidSeq + 1) & 0x0fff;
    if (lastUuidSeq === 0) {
      ms += 1;
      lastUuidMs = ms;
    }
  } else {
    lastUuidMs = ms;
    lastUuidSeq = ((rnd[0] << 8) | rnd[1]) & 0x0fff;
  }

  const hi = Math.floor(ms / 0x10000);
  const lo = ms & 0xffff;
  bytes[0] = (hi >>> 24) & 0xff;
  bytes[1] = (hi >>> 16) & 0xff;
  bytes[2] = (hi >>> 8) & 0xff;
  bytes[3] = hi & 0xff;
  bytes[4] = (lo >>> 8) & 0xff;
  bytes[5] = lo & 0xff;
  bytes[6] = 0x70 | ((lastUuidSeq >>> 8) & 0x0f);
  bytes[7] = lastUuidSeq & 0xff;
  bytes[8] = 0x80 | (rnd[2] & 0x3f);
  for (let i = 0; i < 7; i += 1) bytes[9 + i] = rnd[3 + i];

  const hex = toHex(bytes);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Validates and parses a UUIDv7 string.
 * @param {string} id
 * @returns {{ timestampMs: number, version: 7, bytes: Uint8Array }}
 */
export function parseUuidV7(id) {
  if (typeof id !== 'string' || !UUID_V7_RE.test(id)) {
    throw new RangeError('Invalid UUIDv7 string');
  }
  const bytes = fromHex(id.replace(/-/g, ''));
  const hi = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
  const lo = (bytes[4] << 8) | bytes[5];
  return { timestampMs: hi * 0x10000 + lo, version: 7, bytes };
}

let lastUlidMs = -1;
const lastUlidRand = new Uint8Array(10);

/** @param {Uint8Array} buf */
function increment80(buf) {
  for (let i = buf.length - 1; i >= 0; i -= 1) {
    if (buf[i] < 255) { buf[i] += 1; return true; }
    buf[i] = 0;
  }
  return false;
}

/**
 * Generates a 26-character monotonic Crockford Base32 ULID string.
 * @param {{ now?: () => number, random?: (length: number) => Uint8Array }} [options]
 * @returns {string}
 */
export function ulid({ now = () => Date.now(), random = randomBytes } = {}) {
  let ms = Math.floor(now());
  if (!Number.isFinite(ms) || ms < 0 || ms > 0xffffffffffff) throw new RangeError('Invalid timestamp for ULID');
  const rand = new Uint8Array(10);
  if (ms === lastUlidMs) {
    rand.set(lastUlidRand);
    if (!increment80(rand)) throw new RangeError('ULID random overflow within same millisecond');
  } else {
    const fresh = random(10);
    if (fresh.length < 10) throw new RangeError('random() must return at least 10 bytes');
    rand.set(fresh.subarray(0, 10));
    lastUlidMs = ms;
  }
  lastUlidRand.set(rand);

  let timePart = '';
  let t = ms;
  for (let i = 0; i < 10; i += 1) {
    timePart = CROCKFORD[t % 32] + timePart;
    t = Math.floor(t / 32);
  }
  // Encode 80 bits into 16 Base32 characters.
  let out = timePart;
  let bits = 0;
  let acc = 0;
  for (let i = 0; i < 10; i += 1) {
    acc = (acc << 8) | rand[i];
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += CROCKFORD[(acc >>> bits) & 31];
    }
  }
  return out;
}

/**
 * Validates a ULID string and returns its embedded Unix epoch millisecond timestamp.
 * @param {string} id
 * @returns {number}
 */
export function decodeUlidTime(id) {
  if (typeof id !== 'string' || id.length !== 26) throw new RangeError('Invalid ULID string');
  for (let i = 0; i < 26; i += 1) {
    const code = id.charCodeAt(i);
    if (code >= 128 || CROCKFORD_MAP[code] < 0) throw new RangeError('Invalid ULID character');
  }
  const first = CROCKFORD_MAP[id.charCodeAt(0)];
  if (first > 7) throw new RangeError('ULID timestamp overflow');
  let ms = 0;
  for (let i = 0; i < 10; i += 1) {
    ms = ms * 32 + CROCKFORD_MAP[id.charCodeAt(i)];
  }
  return ms;
}

/**
 * Creates a 64-bit Snowflake ID generator (41-bit timestamp, 5-bit datacenter, 5-bit worker, 12-bit sequence).
 * @param {{ workerId?: number, datacenterId?: number, epoch?: number, now?: () => number }} [options]
 */
export function createSnowflake({ workerId = 0, datacenterId = 0, epoch = 1704067200000, now = () => Date.now() } = {}) {
  if (!Number.isInteger(workerId) || workerId < 0 || workerId > 31) throw new RangeError('workerId must be 0..31');
  if (!Number.isInteger(datacenterId) || datacenterId < 0 || datacenterId > 31) throw new RangeError('datacenterId must be 0..31');
  if (!Number.isFinite(epoch)) throw new RangeError('epoch must be a finite timestamp');

  const epochBig = BigInt(Math.floor(epoch));
  const dcShift = (BigInt(datacenterId) << 17n) | (BigInt(workerId) << 12n);
  let lastTs = -1;
  let seq = 0;

  function next() {
    const ts = Math.floor(now());
    if (ts < lastTs) throw new RangeError('Clock moved backwards in Snowflake generator');
    if (ts === lastTs) {
      seq = (seq + 1) & 0x0fff;
      if (seq === 0) throw new RangeError('Snowflake sequence overflow within same millisecond');
    } else {
      seq = 0;
      lastTs = ts;
    }
    return ((BigInt(ts) - epochBig) << 22n) | dcShift | BigInt(seq);
  }

  return {
    next,
    nextString() {
      return next().toString(10);
    },
    /** @param {bigint | string} id */
    parse(id) {
      const value = typeof id === 'bigint' ? id : BigInt(id);
      return {
        timestampMs: Number((value >> 22n) + epochBig),
        datacenterId: Number((value >> 17n) & 31n),
        workerId: Number((value >> 12n) & 31n),
        sequence: Number(value & 0x0fffn),
      };
    },
  };
}

/**
 * Generates an unbiased URL-safe (or custom-alphabet) random ID using bitmask rejection sampling.
 * @param {number} [size]
 * @param {string} [alphabet]
 * @param {{ random?: (length: number) => Uint8Array }} [options]
 * @returns {string}
 */
export function nanoid(size = 21, alphabet = DEFAULT_NANOID_ALPHABET, { random = randomBytes } = {}) {
  if (!Number.isInteger(size) || size < 0) throw new RangeError('size must be a non-negative integer');
  if (typeof alphabet !== 'string' || alphabet.length < 2 || alphabet.length > 256) {
    throw new RangeError('alphabet length must be 2..256');
  }
  if (size === 0) return '';
  const len = alphabet.length;
  const mask = (2 << Math.floor(Math.log2(len - 1))) - 1;
  const step = Math.ceil((1.6 * mask * size) / len);
  let id = '';
  for (;;) {
    const bytes = random(step);
    for (let i = 0; i < bytes.length; i += 1) {
      const idx = bytes[i] & mask;
      if (idx < len) {
        id += alphabet[idx];
        if (id.length === size) return id;
      }
    }
  }
}
