// @ts-check

const FNV32_OFFSET = 0x811c9dc5;
const FNV32_PRIME = 0x01000193;
const FNV64_OFFSET = 0xcbf29ce484222325n;
const FNV64_PRIME = 0x100000001b3n;
const FNV64_MASK = 0xffffffffffffffffn;
const textEncoder = new TextEncoder();
const BYTE_BIGINT = Array.from({ length: 256 }, (_, i) => BigInt(i));

/** @param {number} hash @param {string} str @returns {number} */
function fnv32UpdateStr(hash, str) {
  const len = str.length;
  for (let i = 0; i < len; i += 1) {
    const code = str.charCodeAt(i);
    if (code >= 0x80) {
      const rest = textEncoder.encode(str.slice(i));
      for (let j = 0; j < rest.length; j += 1) {
        hash = Math.imul(hash ^ rest[j], FNV32_PRIME);
      }
      return hash;
    }
    hash = Math.imul(hash ^ code, FNV32_PRIME);
  }
  return hash;
}

/** @param {bigint} hash @param {string} str @returns {bigint} */
function fnv64UpdateStr(hash, str) {
  const len = str.length;
  for (let i = 0; i < len; i += 1) {
    const code = str.charCodeAt(i);
    if (code >= 0x80) {
      const rest = textEncoder.encode(str.slice(i));
      for (let j = 0; j < rest.length; j += 1) {
        hash = ((hash ^ BYTE_BIGINT[rest[j]]) * FNV64_PRIME) & FNV64_MASK;
      }
      return hash;
    }
    hash = ((hash ^ BYTE_BIGINT[code]) * FNV64_PRIME) & FNV64_MASK;
  }
  return hash;
}

/** @param {Uint8Array | string} input @returns {number} */
export function fnv1a32(input) {
  let hash = FNV32_OFFSET;
  if (typeof input === 'string') {
    hash = fnv32UpdateStr(hash, input);
  } else {
    for (let i = 0; i < input.length; i += 1) {
      hash = Math.imul(hash ^ input[i], FNV32_PRIME);
    }
  }
  return hash >>> 0;
}

/** @param {Uint8Array | string} input @returns {bigint} */
export function fnv1a64(input) {
  let hash = FNV64_OFFSET;
  if (typeof input === 'string') {
    hash = fnv64UpdateStr(hash, input);
  } else {
    for (let i = 0; i < input.length; i += 1) {
      hash = ((hash ^ BYTE_BIGINT[input[i]]) * FNV64_PRIME) & FNV64_MASK;
    }
  }
  return hash;
}

/** @param {Uint8Array | string} input @returns {string} */
export function fnv1a64Hex(input) {
  return fnv1a64(input).toString(16).padStart(16, '0');
}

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

const B_LBRACE = 123;
const B_RBRACE = 125;
const B_LBRACKET = 91;
const B_RBRACKET = 93;
const B_COMMA = 44;
const B_COLON = 58;

/** @param {unknown} value @param {(b: number) => void} writeByte @param {(s: string) => void} writeStr */
function streamCanonical(value, writeByte, writeStr) {
  const ancestors = new Set();
  /** @param {unknown} current @param {boolean} inArray */
  function visit(current, inArray) {
    if (current === null) { writeStr('null'); return; }
    const t = typeof current;
    if (t === 'string' || t === 'boolean') { writeStr(JSON.stringify(current)); return; }
    if (t === 'number') {
      const n = /** @type {number} */ (current);
      writeStr(Number.isFinite(n) ? JSON.stringify(Object.is(n, -0) ? 0 : n) : 'null');
      return;
    }
    if (t === 'bigint') { writeStr(`"__bigint__:${/** @type {bigint} */ (current).toString(10)}"`); return; }
    if (t === 'undefined' || t === 'function' || t === 'symbol') { if (inArray) writeStr('null'); return; }
    if (ancestors.has(current)) throw new TypeError('Converting circular structure to canonical JSON');
    ancestors.add(current);
    try {
      if (Array.isArray(current)) {
        writeByte(B_LBRACKET);
        for (let i = 0; i < current.length; i += 1) {
          if (i > 0) writeByte(B_COMMA);
          visit(current[i], true);
        }
        writeByte(B_RBRACKET);
        return;
      }
      const object = /** @type {Record<string, unknown>} */ (current);
      const keys = Object.keys(object).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
      writeByte(B_LBRACE);
      let wrote = false;
      for (let i = 0; i < keys.length; i += 1) {
        const key = keys[i];
        const v = object[key];
        const vt = typeof v;
        if (vt === 'undefined' || vt === 'function' || vt === 'symbol') continue;
        if (wrote) writeByte(B_COMMA);
        wrote = true;
        writeStr(JSON.stringify(key));
        writeByte(B_COLON);
        visit(v, false);
      }
      writeByte(B_RBRACE);
    } finally { ancestors.delete(current); }
  }
  visit(value, true);
}

/** @param {unknown} value @returns {string} */
export function hashCanonical(value) {
  let hash = FNV64_OFFSET;
  streamCanonical(
    value,
    (b) => { hash = ((hash ^ BYTE_BIGINT[b]) * FNV64_PRIME) & FNV64_MASK; },
    (s) => { hash = fnv64UpdateStr(hash, s); },
  );
  return hash.toString(16).padStart(16, '0');
}

export function createFnv1a32() {
  let hash = FNV32_OFFSET;
  return {
    /** @param {Uint8Array | string} input */
    update(input) {
      if (typeof input === 'string') {
        hash = fnv32UpdateStr(hash, input);
      } else {
        for (let i = 0; i < input.length; i += 1) {
          hash = Math.imul(hash ^ input[i], FNV32_PRIME);
        }
      }
      return this;
    },
    digest() { return hash >>> 0; },
    digestHex() { return (hash >>> 0).toString(16).padStart(8, '0'); },
    reset() { hash = FNV32_OFFSET; return this; },
  };
}

export function createFnv1a64() {
  let hash = FNV64_OFFSET;
  return {
    /** @param {Uint8Array | string} input */
    update(input) {
      if (typeof input === 'string') {
        hash = fnv64UpdateStr(hash, input);
      } else {
        for (let i = 0; i < input.length; i += 1) {
          hash = ((hash ^ BYTE_BIGINT[input[i]]) * FNV64_PRIME) & FNV64_MASK;
        }
      }
      return this;
    },
    digest() { return hash; },
    digestHex() { return hash.toString(16).padStart(16, '0'); },
    reset() { hash = FNV64_OFFSET; return this; },
  };
}

/** @param {unknown} value @returns {number} */
export function hashCanonical32(value) {
  let hash = FNV32_OFFSET;
  streamCanonical(
    value,
    (b) => { hash = Math.imul(hash ^ b, FNV32_PRIME); },
    (s) => { hash = fnv32UpdateStr(hash, s); },
  );
  return hash >>> 0;
}
