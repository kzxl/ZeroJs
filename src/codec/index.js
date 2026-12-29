// @ts-check
import { ByteReader, ByteWriter } from '../bytes/index.js';

const MAGIC_A = 0x5a;
const MAGIC_B = 0x43;
const VERSION = 1;

/** @typedef {{ op: 'replace', value: unknown } | { op: 'object', set: Record<string, Patch>, del: string[] }} Patch */

/** @param {unknown} value @returns {Uint8Array} */
export function encodeSnapshot(value) {
  const strings = [];
  const indices = new Map();
  const intern = (text) => { let index = indices.get(text); if (index === undefined) { index = strings.length; indices.set(text, index); strings.push(text); } return index; };
  const collect = (item) => {
    if (typeof item === 'string') intern(item);
    else if (Array.isArray(item)) for (const child of item) collect(child);
    else if (item !== null && typeof item === 'object' && !(item instanceof Uint8Array)) for (const key of Object.keys(item)) { intern(key); collect(/** @type {Record<string, unknown>} */ (item)[key]); }
  };
  collect(value);
  const body = new ByteWriter(256);
  /** @param {unknown} item */
  const write = (item) => {
    if (item === null) body.writeU8(0);
    else if (item === undefined) body.writeU8(1);
    else if (item === false) body.writeU8(2);
    else if (item === true) body.writeU8(3);
    else if (typeof item === 'number') { if (Number.isSafeInteger(item) && item >= 0) body.writeU8(4).writeVarUint(item); else if (Number.isSafeInteger(item) && item < 0) body.writeU8(5).writeVarUint(-item); else body.writeU8(6).writeF64LE(item); }
    else if (typeof item === 'string') body.writeU8(7).writeVarUint(/** @type {number} */ (indices.get(item)));
    else if (item instanceof Uint8Array) body.writeU8(8).writeVarUint(item.length).writeBytes(item);
    else if (Array.isArray(item)) { body.writeU8(9).writeVarUint(item.length); for (const child of item) write(child); }
    else if (item !== null && typeof item === 'object') { const object = /** @type {Record<string, unknown>} */ (item); const keys = Object.keys(object); body.writeU8(10).writeVarUint(keys.length); for (const key of keys) { body.writeVarUint(/** @type {number} */ (indices.get(key))); write(object[key]); } }
    else throw new TypeError('Unsupported snapshot value');
  };
  write(value);
  const output = new ByteWriter(256); output.writeU8(MAGIC_A).writeU8(MAGIC_B).writeU8(VERSION).writeVarUint(strings.length);
  for (const text of strings) output.writeUtf8(text);
  output.writeBytes(body.view()); return output.toUint8Array();
}

/** @param {Uint8Array} bytes @returns {unknown} */
export function decodeSnapshot(bytes) {
  const reader = new ByteReader(bytes);
  if (reader.readU8() !== MAGIC_A || reader.readU8() !== MAGIC_B) throw new RangeError('Invalid snapshot magic');
  if (reader.readU8() !== VERSION) throw new RangeError('Unsupported snapshot version');
  const count = reader.readVarUint(); const strings = []; for (let i = 0; i < count; i += 1) strings.push(reader.readUtf8());
  const read = () => {
    const tag = reader.readU8();
    if (tag === 0) return null; if (tag === 1) return undefined; if (tag === 2) return false; if (tag === 3) return true;
    if (tag === 4) return reader.readVarUint(); if (tag === 5) return -reader.readVarUint(); if (tag === 6) return reader.readF64LE();
    if (tag === 7) { const index = reader.readVarUint(); if (index >= strings.length) throw new RangeError('Invalid string reference'); return strings[index]; }
    if (tag === 8) return reader.readBytes(reader.readVarUint());
    if (tag === 9) { const length = reader.readVarUint(); const result = []; for (let i = 0; i < length; i += 1) result.push(read()); return result; }
    if (tag === 10) { const length = reader.readVarUint(); const result = {}; for (let i = 0; i < length; i += 1) { const index = reader.readVarUint(); if (index >= strings.length) throw new RangeError('Invalid key reference'); const key = strings[index]; const val = read(); if (key === '__proto__') Object.defineProperty(result, key, { value: val, enumerable: true, writable: true, configurable: true }); else result[key] = val; } return result; }
    throw new RangeError('Invalid snapshot tag');
  };
  const value = read(); if (reader.remaining !== 0) throw new RangeError('Trailing snapshot data'); return value;
}

/** @param {unknown} a @param {unknown} b @returns {boolean} */
function equal(a, b) {
  if (Object.is(a, b)) return true;
  if (a instanceof Uint8Array && b instanceof Uint8Array) return a.length === b.length && a.every((v, i) => v === b[i]);
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => equal(v, b[i]));
  if (isObject(a) && isObject(b)) { const ak = Object.keys(a); const bk = Object.keys(b); return ak.length === bk.length && ak.every((k) => Object.hasOwn(b, k) && equal(a[k], b[k])); }
  return false;
}
/** @param {unknown} value @returns {value is Record<string, unknown>} */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Uint8Array);
/** @param {unknown} prev @param {unknown} next @returns {Patch | null} */
export function diffState(prev, next) {
  if (equal(prev, next)) return null;
  if (!isObject(prev) || !isObject(next)) return { op: 'replace', value: next };
  /** @type {Record<string, Patch>} */ const set = {}; const del = [];
  for (const key of Object.keys(prev)) if (!Object.hasOwn(next, key)) del.push(key);
  for (const key of Object.keys(next)) { const patch = diffState(prev[key], next[key]); if (patch) { if (key === '__proto__') Object.defineProperty(set, key, { value: patch, enumerable: true, writable: true, configurable: true }); else set[key] = patch; } }
  return { op: 'object', set, del };
}
/** @param {unknown} base @param {unknown} patch @returns {unknown} */
export function applyPatch(base, patch) {
  if (patch === null) return base;
  if (!patch || typeof patch !== 'object') throw new TypeError('Invalid patch');
  const p = /** @type {Record<string, unknown>} */ (patch);
  if (p.op === 'replace') return p.value;
  if (p.op !== 'object' || !isObject(p.set) || !Array.isArray(p.del)) throw new TypeError('Invalid patch');
  const result = isObject(base) ? { ...base } : {};
  for (const key of p.del) { if (typeof key !== 'string') throw new TypeError('Invalid patch key'); delete result[key]; }
  for (const [key, child] of Object.entries(p.set)) result[key] = child && typeof child === 'object' && Object.hasOwn(child, 'op') ? applyPatch(result[key], child) : (() => { throw new TypeError('Invalid patch node'); })();
  return result;
}
/** @param {Patch | null} patch @returns {Uint8Array} */
export function encodePatch(patch) { return encodeSnapshot(patch); }
/** @param {Uint8Array} bytes @returns {unknown} */
export function decodePatch(bytes) { return decodeSnapshot(bytes); }
