// @ts-check
import { fromBase64Url, randomBytes, timingSafeEqual, toBase64Url } from '../bytes/index.js';
import { ZeroError } from '../result/index.js';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const BASE32_MAP = new Int8Array(128).fill(-1);
for (let i = 0; i < BASE32_ALPHABET.length; i += 1) BASE32_MAP[BASE32_ALPHABET.charCodeAt(i)] = i;

/** @typedef {Uint8Array | ArrayBuffer | ArrayBufferView | string} CryptoInput */

/** @returns {SubtleCrypto} */
function subtle() {
  const s = globalThis.crypto?.subtle;
  if (!s || typeof s.importKey !== 'function') {
    throw new ZeroError('crypto.unavailable', 'Web Crypto subtle API is unavailable', { status: 501 });
  }
  return s;
}

/** @param {CryptoInput} input @returns {Uint8Array<ArrayBuffer>} */
function toOwnedBytes(input) {
  /** @type {Uint8Array} */
  let view;
  if (typeof input === 'string') view = textEncoder.encode(input);
  else if (input instanceof Uint8Array) view = input;
  else if (input instanceof ArrayBuffer) view = new Uint8Array(input);
  else if (ArrayBuffer.isView(input)) view = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  else throw new TypeError('Expected string, ArrayBuffer, or ArrayBufferView');
  const buf = new ArrayBuffer(view.byteLength);
  const owned = new Uint8Array(buf);
  owned.set(view);
  return owned;
}

/** @param {Uint8Array} bytes @returns {Uint8Array<ArrayBuffer>} */
function copyOwned(bytes) {
  const buf = new ArrayBuffer(bytes.byteLength);
  const owned = new Uint8Array(buf);
  owned.set(bytes);
  return owned;
}

/** @param {CryptoKey | Uint8Array | string} keyOrBytes @param {'encrypt' | 'decrypt'} usage @returns {Promise<CryptoKey>} */
async function importAesKey(keyOrBytes, usage) {
  if (typeof CryptoKey !== 'undefined' && keyOrBytes instanceof CryptoKey) return keyOrBytes;
  const raw = toOwnedBytes(/** @type {CryptoInput} */ (keyOrBytes));
  if (raw.byteLength !== 16 && raw.byteLength !== 24 && raw.byteLength !== 32) {
    throw new RangeError('AES-GCM key must be 16, 24, or 32 bytes');
  }
  return subtle().importKey('raw', raw, { name: 'AES-GCM' }, false, [usage]);
}

/**
 * Encrypts plaintext with AES-GCM and returns `[iv(12)][ciphertext + authTag(16)]`.
 * @param {CryptoInput} plaintext
 * @param {CryptoKey | Uint8Array | string} keyOrBytes
 * @param {{ iv?: Uint8Array, aad?: CryptoInput }} [options]
 * @returns {Promise<Uint8Array>}
 */
export async function aesGcmEncrypt(plaintext, keyOrBytes, { iv, aad } = {}) {
  const key = await importAesKey(keyOrBytes, 'encrypt');
  const nonce = iv ? copyOwned(iv) : copyOwned(randomBytes(12));
  if (nonce.byteLength !== 12) throw new RangeError('AES-GCM IV must be 12 bytes');
  /** @type {AesGcmParams} */
  const params = aad !== undefined ? { name: 'AES-GCM', iv: nonce, additionalData: toOwnedBytes(aad) } : { name: 'AES-GCM', iv: nonce };
  const ct = new Uint8Array(await subtle().encrypt(params, key, toOwnedBytes(plaintext)));
  const out = new Uint8Array(12 + ct.byteLength);
  out.set(nonce, 0);
  out.set(ct, 12);
  return out;
}

/**
 * Decrypts `[iv(12)][ciphertext + authTag(16)]` sealed by `aesGcmEncrypt`.
 * @param {Uint8Array} sealed
 * @param {CryptoKey | Uint8Array | string} keyOrBytes
 * @param {{ aad?: CryptoInput }} [options]
 * @returns {Promise<Uint8Array>}
 */
export async function aesGcmDecrypt(sealed, keyOrBytes, { aad } = {}) {
  if (!(sealed instanceof Uint8Array) || sealed.byteLength < 28) {
    throw new ZeroError('crypto.decrypt_failed', 'Sealed AES-GCM payload is invalid or truncated', { status: 400 });
  }
  try {
    const key = await importAesKey(keyOrBytes, 'decrypt');
    const nonce = copyOwned(sealed.subarray(0, 12));
    const ct = copyOwned(sealed.subarray(12));
    /** @type {AesGcmParams} */
    const params = aad !== undefined ? { name: 'AES-GCM', iv: nonce, additionalData: toOwnedBytes(aad) } : { name: 'AES-GCM', iv: nonce };
    return new Uint8Array(await subtle().decrypt(params, key, ct));
  } catch (cause) {
    if (cause instanceof ZeroError) throw cause;
    throw new ZeroError('crypto.decrypt_failed', 'AES-GCM decryption or authentication failed', { status: 400, cause });
  }
}

/**
 * Derives key bytes using PBKDF2.
 * @param {CryptoInput} password
 * @param {CryptoInput} salt
 * @param {{ iterations?: number, length?: number, hash?: 'SHA-256' | 'SHA-384' | 'SHA-512' | 'SHA-1' }} [options]
 * @returns {Promise<Uint8Array>}
 */
export async function pbkdf2Derive(password, salt, { iterations = 100_000, length = 32, hash = 'SHA-256' } = {}) {
  if (!Number.isInteger(iterations) || iterations < 1) throw new RangeError('iterations must be a positive integer');
  if (!Number.isInteger(length) || length < 1) throw new RangeError('length must be a positive integer');
  const baseKey = await subtle().importKey('raw', toOwnedBytes(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle().deriveBits(
    { name: 'PBKDF2', salt: toOwnedBytes(salt), iterations, hash },
    baseKey,
    length * 8,
  );
  return new Uint8Array(bits);
}

/**
 * Derives key bytes using HKDF.
 * @param {CryptoInput} ikm
 * @param {{ salt?: CryptoInput, info?: CryptoInput, length?: number, hash?: 'SHA-256' | 'SHA-384' | 'SHA-512' | 'SHA-1' }} [options]
 * @returns {Promise<Uint8Array>}
 */
export async function hkdfDerive(ikm, { salt = new Uint8Array(0), info = new Uint8Array(0), length = 32, hash = 'SHA-256' } = {}) {
  if (!Number.isInteger(length) || length < 1) throw new RangeError('length must be a positive integer');
  const baseKey = await subtle().importKey('raw', toOwnedBytes(ikm), 'HKDF', false, ['deriveBits']);
  const bits = await subtle().deriveBits(
    { name: 'HKDF', hash, salt: toOwnedBytes(salt), info: toOwnedBytes(info) },
    baseKey,
    length * 8,
  );
  return new Uint8Array(bits);
}

/** @param {string} jsonText @returns {Record<string, unknown> | null} */
function parsePlainJsonObject(jsonText) {
  const parsed = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  if (Object.hasOwn(parsed, '__proto__')) {
    const clean = Object.create(Object.prototype);
    for (const key of Object.keys(parsed)) {
      if (key === '__proto__') continue;
      clean[key] = parsed[key];
    }
    return clean;
  }
  return parsed;
}

/** @param {string} b64 */
function decodeJsonPart(b64) {
  return parsePlainJsonObject(textDecoder.decode(fromBase64Url(b64)));
}

/** @param {unknown} obj */
function encodeJsonPart(obj) {
  return toBase64Url(textEncoder.encode(JSON.stringify(obj)));
}

/**
 * Signs a JWT (`HS256` or `ES256`) per RFC 7519.
 * @param {Record<string, unknown>} payload
 * @param {string | Uint8Array | CryptoKey} secretOrKey
 * @param {{ alg?: 'HS256' | 'ES256', expiresInSec?: number, notBeforeSec?: number, issuer?: string, audience?: string | string[], subject?: string, jwtId?: string, header?: Record<string, unknown>, now?: () => number }} [options]
 * @returns {Promise<string>}
 */
export async function signJwt(payload, secretOrKey, {
  alg = 'HS256',
  expiresInSec,
  notBeforeSec,
  issuer,
  audience,
  subject,
  jwtId,
  header,
  now = () => Date.now(),
} = {}) {
  if (alg !== 'HS256' && alg !== 'ES256') throw new RangeError(`Unsupported JWT algorithm: ${String(alg)}`);
  const nowSec = Math.floor(now() / 1000);
  /** @type {Record<string, unknown>} */
  const claims = { ...payload };
  if (claims.iat === undefined) claims.iat = nowSec;
  if (expiresInSec !== undefined) claims.exp = nowSec + expiresInSec;
  if (notBeforeSec !== undefined) claims.nbf = nowSec + notBeforeSec;
  if (issuer !== undefined) claims.iss = issuer;
  if (audience !== undefined) claims.aud = audience;
  if (subject !== undefined) claims.sub = subject;
  if (jwtId !== undefined) claims.jti = jwtId;

  const jwtHeader = { ...(header ?? {}), alg, typ: 'JWT' };
  const signingInput = `${encodeJsonPart(jwtHeader)}.${encodeJsonPart(claims)}`;
  const inputBytes = toOwnedBytes(signingInput);

  /** @type {Uint8Array} */
  let signature;
  if (alg === 'HS256') {
    const key = typeof CryptoKey !== 'undefined' && secretOrKey instanceof CryptoKey
      ? secretOrKey
      : await subtle().importKey('raw', toOwnedBytes(/** @type {CryptoInput} */ (secretOrKey)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    signature = new Uint8Array(await subtle().sign('HMAC', key, inputBytes));
  } else {
    if (typeof CryptoKey === 'undefined' || !(secretOrKey instanceof CryptoKey)) {
      throw new TypeError('ES256 signing requires a CryptoKey private key');
    }
    signature = new Uint8Array(await subtle().sign({ name: 'ECDSA', hash: 'SHA-256' }, secretOrKey, inputBytes));
  }
  return `${signingInput}.${toBase64Url(signature)}`;
}

/**
 * Decodes a JWT structurally WITHOUT verifying its signature.
 * @param {string} token
 * @returns {{ header: Record<string, unknown>, payload: Record<string, unknown>, signature: Uint8Array } | null}
 */
export function decodeJwt(token) {
  try {
    if (typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
    const header = decodeJsonPart(parts[0]);
    const payload = decodeJsonPart(parts[1]);
    if (!header || !payload) return null;
    return { header, payload, signature: fromBase64Url(parts[2]) };
  } catch {
    return null;
  }
}

/**
 * Verifies a JWT signature and standard time/issuer/audience claims. Returns null on any failure.
 * @param {string} token
 * @param {string | Uint8Array | CryptoKey} secretOrKey
 * @param {{ alg?: 'HS256' | 'ES256', issuer?: string, audience?: string, clockToleranceSec?: number, now?: () => number }} [options]
 * @returns {Promise<{ header: Record<string, unknown>, payload: Record<string, unknown> } | null>}
 */
export async function verifyJwt(token, secretOrKey, {
  alg = 'HS256',
  issuer,
  audience,
  clockToleranceSec = 0,
  now = () => Date.now(),
} = {}) {
  try {
    if (alg !== 'HS256' && alg !== 'ES256') return null;
    if (typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
    const header = decodeJsonPart(parts[0]);
    const payload = decodeJsonPart(parts[1]);
    if (!header || !payload || header.alg !== alg) return null;
    const signature = fromBase64Url(parts[2]);
    const signingBytes = toOwnedBytes(`${parts[0]}.${parts[1]}`);

    if (alg === 'HS256') {
      if (signature.byteLength !== 32) return null;
      const key = typeof CryptoKey !== 'undefined' && secretOrKey instanceof CryptoKey
        ? secretOrKey
        : await subtle().importKey('raw', toOwnedBytes(/** @type {CryptoInput} */ (secretOrKey)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      const expected = new Uint8Array(await subtle().sign('HMAC', key, signingBytes));
      if (!timingSafeEqual(signature, expected)) return null;
    } else {
      if (typeof CryptoKey === 'undefined' || !(secretOrKey instanceof CryptoKey)) return null;
      const ok = await subtle().verify({ name: 'ECDSA', hash: 'SHA-256' }, secretOrKey, copyOwned(signature), signingBytes);
      if (!ok) return null;
    }

    const nowSec = Math.floor(now() / 1000);
    if (payload.exp !== undefined) {
      if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) return null;
      if (nowSec > payload.exp + clockToleranceSec) return null;
    }
    if (payload.nbf !== undefined) {
      if (typeof payload.nbf !== 'number' || !Number.isFinite(payload.nbf)) return null;
      if (nowSec + clockToleranceSec < payload.nbf) return null;
    }
    if (issuer !== undefined && payload.iss !== issuer) return null;
    if (audience !== undefined) {
      const aud = payload.aud;
      const match = Array.isArray(aud) ? aud.includes(audience) : aud === audience;
      if (!match) return null;
    }
    return { header, payload };
  } catch {
    return null;
  }
}

/** @param {string} str @returns {Uint8Array} */
function decodeBase32(str) {
  const cleaned = str.toUpperCase().replace(/[\s=-]+/g, '');
  if (!cleaned) throw new RangeError('Empty Base32 secret');
  const out = new Uint8Array(Math.floor((cleaned.length * 5) / 8));
  let bits = 0;
  let value = 0;
  let index = 0;
  for (let i = 0; i < cleaned.length; i += 1) {
    const code = cleaned.charCodeAt(i);
    const val = code < 128 ? BASE32_MAP[code] : -1;
    if (val < 0) throw new RangeError('Invalid Base32 character');
    value = (value << 5) | val;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out[index++] = (value >>> bits) & 0xff;
    }
  }
  return out;
}

/** @param {Uint8Array | string} secret @returns {Uint8Array<ArrayBuffer>} */
function normalizeTotpSecret(secret) {
  if (secret instanceof Uint8Array) return copyOwned(secret);
  if (typeof secret === 'string') return copyOwned(decodeBase32(secret));
  throw new TypeError('TOTP secret must be a Uint8Array or Base32 string');
}

/**
 * Generates an RFC 6238 TOTP code.
 * @param {Uint8Array | string} secretBytesOrBase32
 * @param {{ timeMs?: number, stepSec?: number, digits?: number, algorithm?: 'SHA-1' | 'SHA-256' | 'SHA-512' }} [options]
 * @returns {Promise<string>}
 */
export async function totpGenerate(secretBytesOrBase32, {
  timeMs = Date.now(),
  stepSec = 30,
  digits = 6,
  algorithm = 'SHA-1',
} = {}) {
  if (!Number.isInteger(stepSec) || stepSec < 1) throw new RangeError('stepSec must be a positive integer');
  if (!Number.isInteger(digits) || digits < 4 || digits > 10) throw new RangeError('digits must be 4..10');
  const counter = Math.floor(timeMs / 1000 / stepSec);
  const counterBuf = new ArrayBuffer(8);
  const view = new DataView(counterBuf);
  view.setUint32(0, Math.floor(counter / 0x100000000), false);
  view.setUint32(4, counter >>> 0, false);

  const keyBytes = normalizeTotpSecret(secretBytesOrBase32);
  const key = await subtle().importKey('raw', keyBytes, { name: 'HMAC', hash: algorithm }, false, ['sign']);
  const mac = new Uint8Array(await subtle().sign('HMAC', key, new Uint8Array(counterBuf)));
  const offset = mac[mac.length - 1] & 0x0f;
  const binary =
    ((mac[offset] & 0x7f) << 24) |
    ((mac[offset + 1] & 0xff) << 16) |
    ((mac[offset + 2] & 0xff) << 8) |
    (mac[offset + 3] & 0xff);
  const mod = 10 ** digits;
  return String(binary % mod).padStart(digits, '0');
}

/**
 * Verifies an RFC 6238 TOTP code in constant time across `[-window .. +window]`.
 * @param {string} code
 * @param {Uint8Array | string} secretBytesOrBase32
 * @param {{ timeMs?: number, stepSec?: number, digits?: number, window?: number, algorithm?: 'SHA-1' | 'SHA-256' | 'SHA-512' }} [options]
 * @returns {Promise<{ valid: boolean, delta: number | null }>}
 */
export async function totpVerify(code, secretBytesOrBase32, {
  timeMs = Date.now(),
  stepSec = 30,
  digits = 6,
  window = 1,
  algorithm = 'SHA-1',
} = {}) {
  if (typeof code !== 'string') return { valid: false, delta: null };
  const cleaned = code.trim();
  if (cleaned.length !== digits || !/^\d+$/.test(cleaned)) return { valid: false, delta: null };
  const candidate = textEncoder.encode(cleaned);
  let matchedDelta = null;
  let valid = false;
  for (let delta = -window; delta <= window; delta += 1) {
    const expected = await totpGenerate(secretBytesOrBase32, {
      timeMs: timeMs + delta * stepSec * 1000,
      stepSec,
      digits,
      algorithm,
    });
    if (timingSafeEqual(candidate, textEncoder.encode(expected)) && !valid) {
      valid = true;
      matchedDelta = delta;
    }
  }
  return { valid, delta: matchedDelta };
}
