// @ts-check
import { fromBase64Url, timingSafeEqual, toBase64Url } from '../bytes/index.js';

const encoder = new TextEncoder();
const fatalUtf8 = new TextDecoder('utf-8', { fatal: true });

/** @param {string | Uint8Array | CryptoKey} secret @param {string | Uint8Array | ArrayBuffer | ArrayBufferView} data @returns {Promise<Uint8Array>} */
export async function hmacSha256(secret, data) {
  let key;
  if (typeof secret === 'string' || secret instanceof Uint8Array) {
    const rawKey = typeof secret === 'string' ? encoder.encode(secret) : new Uint8Array(secret);
    key = await globalThis.crypto.subtle.importKey('raw', rawKey, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  } else {
    key = secret;
  }
  const view = typeof data === 'string' ? encoder.encode(data)
    : data instanceof Uint8Array ? data
      : data instanceof ArrayBuffer ? new Uint8Array(data)
        : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  const owned = new Uint8Array(view.byteLength);
  owned.set(view);
  return new Uint8Array(await globalThis.crypto.subtle.sign('HMAC', key, owned));
}

/** @param {string} payload @param {string | Uint8Array | CryptoKey} secret @returns {Promise<string>} */
export async function signToken(payload, secret) {
  const bytes = encoder.encode(payload);
  return `${toBase64Url(bytes)}.${toBase64Url(await hmacSha256(secret, bytes))}`;
}

/** @param {string} token @param {string | Uint8Array | CryptoKey} secret @returns {Promise<string | null>} */
export async function verifyToken(token, secret) {
  try {
    if (typeof token !== 'string') return null;
    const separator = token.indexOf('.');
    if (separator < 0 || separator !== token.lastIndexOf('.')) return null;
    const sigPart = token.slice(separator + 1);
    if (sigPart.length !== 43) return null;
    const payloadBytes = fromBase64Url(token.slice(0, separator));
    const signature = fromBase64Url(sigPart);
    if (signature.length !== 32) return null;
    const expected = await hmacSha256(secret, payloadBytes);
    if (expected.length !== 32 || !timingSafeEqual(signature, expected)) return null;
    return fatalUtf8.decode(payloadBytes);
  } catch {
    return null;
  }
}
