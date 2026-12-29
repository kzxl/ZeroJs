// @ts-check

const FNV32_OFFSET = 0x811c9dc5;
const FNV32_PRIME = 0x01000193;
const FNV64_OFFSET = 0xcbf29ce484222325n;
const FNV64_PRIME = 0x100000001b3n;
const FNV64_MASK = 0xffffffffffffffffn;
const textEncoder = new TextEncoder();
const BYTE_BIGINT = Array.from({ length: 256 }, (_, i) => BigInt(i));

/** @param {Uint8Array | string} input @returns {Uint8Array} */
function asBytes(input) { return typeof input === 'string' ? textEncoder.encode(input) : input; }

/** @param {Uint8Array | string} input @returns {number} */
export function fnv1a32(input) {
  let hash = FNV32_OFFSET;
  for (const byte of asBytes(input)) hash = Math.imul(hash ^ byte, FNV32_PRIME);
  return hash >>> 0;
}

/** @param {Uint8Array | string} input @returns {bigint} */
export function fnv1a64(input) {
  let hash = FNV64_OFFSET;
  for (const byte of asBytes(input)) hash = ((hash ^ BYTE_BIGINT[byte]) * FNV64_PRIME) & FNV64_MASK;
  return hash;
}

/** @param {Uint8Array | string} input @returns {string} */
export function fnv1a64Hex(input) { return fnv1a64(input).toString(16).padStart(16, '0'); }

/** @param {unknown} value @returns {string} */
export function stableStringify(value) {
  const ancestors = new Set();
  /** @param {unknown} current @param {boolean} inArray @returns {string | undefined} */
  function serialize(current, inArray = false) {
    if (current === null) return 'null';
    if (typeof current === 'string' || typeof current === 'boolean') return JSON.stringify(current);
    if (typeof current === 'number') return Number.isFinite(current) ? JSON.stringify(Object.is(current, -0) ? 0 : current) : 'null';
    if (typeof current === 'bigint') return JSON.stringify(`__bigint__:${current.toString(10)}`);
    if (typeof current === 'undefined' || typeof current === 'function' || typeof current === 'symbol') return inArray ? 'null' : undefined;
    if (ancestors.has(current)) throw new TypeError('Converting circular structure to canonical JSON');
    ancestors.add(current);
    try {
      if (Array.isArray(current)) return `[${current.map((item) => serialize(item, true) ?? 'null').join(',')}]`;
      const object = /** @type {Record<string, unknown>} */ (current);
      const keys = Object.keys(object).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
      const fields = [];
      for (const key of keys) {
        const encoded = serialize(object[key]);
        if (encoded !== undefined) fields.push(`${JSON.stringify(key)}:${encoded}`);
      }
      return `{${fields.join(',')}}`;
    } finally { ancestors.delete(current); }
  }
  return serialize(value, true) ?? 'null';
}

/** @param {unknown} value @param {{ update(input: Uint8Array | string): unknown }} hasher */
function streamCanonical(value, hasher) {
  const ancestors = new Set();
  /** @param {unknown} current @param {boolean} inArray */
  function visit(current, inArray) {
    if (current === null) { hasher.update('null'); return; }
    const t = typeof current;
    if (t === 'string' || t === 'boolean') { hasher.update(JSON.stringify(current)); return; }
    if (t === 'number') {
      const n = /** @type {number} */ (current);
      hasher.update(Number.isFinite(n) ? JSON.stringify(Object.is(n, -0) ? 0 : n) : 'null');
      return;
    }
    if (t === 'bigint') { hasher.update(JSON.stringify(`__bigint__:${/** @type {bigint} */ (current).toString(10)}`)); return; }
    if (t === 'undefined' || t === 'function' || t === 'symbol') { if (inArray) hasher.update('null'); return; }
    if (ancestors.has(current)) throw new TypeError('Converting circular structure to canonical JSON');
    ancestors.add(current);
    try {
      if (Array.isArray(current)) {
        hasher.update('[');
        for (let i = 0; i < current.length; i += 1) {
          if (i > 0) hasher.update(',');
          visit(current[i], true);
        }
        hasher.update(']');
        return;
      }
      const object = /** @type {Record<string, unknown>} */ (current);
      const keys = Object.keys(object).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
      hasher.update('{');
      let wrote = false;
      for (let i = 0; i < keys.length; i += 1) {
        const key = keys[i];
        const v = object[key];
        const vt = typeof v;
        if (vt === 'undefined' || vt === 'function' || vt === 'symbol') continue;
        if (wrote) hasher.update(',');
        wrote = true;
        hasher.update(JSON.stringify(key));
        hasher.update(':');
        visit(v, false);
      }
      hasher.update('}');
    } finally { ancestors.delete(current); }
  }
  visit(value, true);
}

/** @param {unknown} value @returns {string} */
export function hashCanonical(value) { const h = createFnv1a64(); streamCanonical(value, h); return h.digestHex(); }
export function createFnv1a32() { let hash=FNV32_OFFSET;return {update(input){for(const b of asBytes(input))hash=Math.imul(hash^b,FNV32_PRIME);return this;},digest(){return hash>>>0;},digestHex(){return (hash>>>0).toString(16).padStart(8,'0');},reset(){hash=FNV32_OFFSET;return this;}}; }
export function createFnv1a64() { let hash=FNV64_OFFSET;return {update(input){for(const b of asBytes(input))hash=((hash^BYTE_BIGINT[b])*FNV64_PRIME)&FNV64_MASK;return this;},digest(){return hash;},digestHex(){return hash.toString(16).padStart(16,'0');},reset(){hash=FNV64_OFFSET;return this;}}; }
/** @param {unknown} value @returns {number} */
export function hashCanonical32(value) { const h = createFnv1a32(); streamCanonical(value, h); return h.digest(); }
