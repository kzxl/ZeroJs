// @ts-check

/** @typedef {'i32' | 'u32' | 'f32' | 'f64' | 'string' | 'any'} ColumnType */
/** @typedef {Record<string, ColumnType>} ColumnSchema */
/** @typedef {Record<string, Int32Array | Uint32Array | Float32Array | Float64Array | unknown[]>} ColumnMap */
/** @typedef {{ scrollTop: number, rowHeight: number, viewportHeight: number, overscan?: number }} VirtualWindowOptions */
/** @typedef {{ start: number, end: number, offsetTop: number, totalHeight: number, slice: Int32Array | null }} VirtualWindow */

const numericConstructors = /** @type {const} */ ({
  i32: Int32Array,
  u32: Uint32Array,
  f32: Float32Array,
  f64: Float64Array
});
const validTypes = new Set(['i32', 'u32', 'f32', 'f64', 'string', 'any']);

/**
 * @param {ColumnSchema} schema
 * @param {number} [initialCapacity]
 */
export function createColumnTable(schema, initialCapacity = 64) {
  if (!Number.isInteger(initialCapacity) || initialCapacity < 1) {
    throw new RangeError('initialCapacity must be an integer greater than zero');
  }
  const names = Object.keys(schema);
  for (const name of names) {
    if (!validTypes.has(schema[name])) throw new RangeError(`Invalid column type for ${name}`);
  }

  /** @type {ColumnMap} */
  const columns = {};
  for (const name of names) {
    const type = schema[name];
    const Constructor = type in numericConstructors
      ? numericConstructors[/** @type {'i32' | 'u32' | 'f32' | 'f64'} */ (type)]
      : null;
    columns[name] = Constructor ? new Constructor(initialCapacity) : new Array(initialCapacity);
  }
  let count = 0;
  let capacity = initialCapacity;

  function grow(required) {
    if (required <= capacity) return;
    let next = capacity;
    while (next < required) next *= 2;
    for (const name of names) {
      const current = columns[name];
      if (Array.isArray(current)) {
        current.length = next;
      } else {
        const replacement = new current.constructor(next);
        replacement.set(current);
        columns[name] = replacement;
      }
    }
    capacity = next;
  }

  function append(row) {
    grow(count + 1);
    const index = count++;
    for (const name of names) columns[name][index] = row[name];
    return index;
  }

  return {
    append,
    appendBatch(rows) {
      if (Array.isArray(rows)) grow(count + rows.length);
      for (const row of rows) append(row);
      return count;
    },
    getRow(index) {
      if (!Number.isInteger(index) || index < 0 || index >= count) throw new RangeError('Row index out of bounds');
      /** @type {Record<string, unknown>} */
      const row = {};
      for (const name of names) row[name] = columns[name][index];
      return row;
    },
    setCell(rowIndex, colName, value) {
      if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= count) throw new RangeError('Row index out of bounds');
      if (!Object.hasOwn(columns, colName)) throw new RangeError(`Unknown column: ${colName}`);
      columns[colName][rowIndex] = value;
    },
    getColumn(colName) {
      if (!Object.hasOwn(columns, colName)) throw new RangeError(`Unknown column: ${colName}`);
      return columns[colName];
    },
    clear() {
      for (const name of names) {
        if (Array.isArray(columns[name])) columns[name].fill(undefined, 0, count);
      }
      count = 0;
    },
    get rowCount() { return count; },
    get capacity() { return capacity; },
    get columns() { return columns; },
    filterIndices(predicate, indices) {
      /** @type {number[]} */
      const matched = [];
      if (indices === undefined) {
        for (let i = 0; i < count; i++) if (predicate(i, columns)) matched.push(i);
      } else {
        for (const i of indices) if (i >= 0 && i < count && predicate(i, columns)) matched.push(i);
      }
      return Int32Array.from(matched);
    },
    sortIndices(colName, { desc = false, indices } = {}) {
      if (!Object.hasOwn(columns, colName)) throw new RangeError(`Unknown column: ${colName}`);
      const values = columns[colName];
      const colType = schema[colName];
      if (indices === undefined && count >= 128 && (colType === 'i32' || colType === 'u32')) {
        const typed = /** @type {Int32Array | Uint32Array} */ (values);
        const mask = colType === 'i32' ? (desc ? 0x7fffffff : 0x80000000) : (desc ? 0xffffffff : 0);
        const counts = new Uint32Array(256);
        let src = new Int32Array(count);
        let dst = new Int32Array(count);
        for (let i = 0; i < count; i += 1) src[i] = i;
        for (let shift = 0; shift < 32; shift += 8) {
          counts.fill(0);
          for (let i = 0; i < count; i += 1) {
            counts[((typed[src[i]] ^ mask) >>> shift) & 255] += 1;
          }
          let total = 0;
          for (let b = 0; b < 256; b += 1) {
            const c = counts[b];
            counts[b] = total;
            total += c;
          }
          for (let i = 0; i < count; i += 1) {
            const rowIdx = src[i];
            const bucket = ((typed[rowIdx] ^ mask) >>> shift) & 255;
            dst[counts[bucket]++] = rowIdx;
          }
          const tmp = src;
          src = dst;
          dst = tmp;
        }
        return src;
      }
      const len = indices !== undefined ? indices.length : count;
      const sorted = new Array(len);
      if (indices !== undefined) {
        for (let i = 0; i < len; i += 1) sorted[i] = indices[i];
      } else {
        for (let i = 0; i < len; i += 1) sorted[i] = i;
      }
      const isNumeric = !Array.isArray(values);
      if (isNumeric) {
        sorted.sort((left, right) => {
          const a = values[left];
          const b = values[right];
          const na = Number.isNaN(a);
          const nb = Number.isNaN(b);
          if (na || nb) return na === nb ? left - right : na ? 1 : -1;
          const diff = desc ? b - a : a - b;
          return diff || (left - right);
        });
      } else {
        sorted.sort((left, right) => {
          const a = values[left];
          const b = values[right];
          const ma = a === undefined || a === null || Number.isNaN(a);
          const mb = b === undefined || b === null || Number.isNaN(b);
          if (ma || mb) return ma === mb ? left - right : ma ? 1 : -1;
          const cmp = a < b ? (desc ? 1 : -1) : a > b ? (desc ? -1 : 1) : 0;
          return cmp || (left - right);
        });
      }
      return Int32Array.from(sorted);
    },
    virtualWindow(totalOrIndices, { scrollTop, rowHeight, viewportHeight, overscan = 4 }) {
      if (!Number.isFinite(rowHeight) || rowHeight <= 0) throw new RangeError('rowHeight must be a positive finite number');
      const indexed = totalOrIndices instanceof Int32Array;
      const rawTotal = indexed ? totalOrIndices.length : Number(totalOrIndices);
      const total = Number.isFinite(rawTotal) ? Math.max(0, Math.floor(rawTotal)) : 0;
      const totalHeight = total * rowHeight;
      const maxScroll = Math.max(0, totalHeight - Math.max(0, viewportHeight));
      const clampedScroll = Math.min(maxScroll, Math.max(0, Number.isFinite(scrollTop) ? scrollTop : 0));
      const visibleStart = Math.floor(clampedScroll / rowHeight);
      const visibleEnd = Math.ceil((clampedScroll + Math.max(0, viewportHeight)) / rowHeight);
      const start = Math.min(total, Math.max(0, visibleStart - overscan));
      const end = Math.min(total, Math.max(start, visibleEnd + overscan));
      return {
        start,
        end,
        offsetTop: start * rowHeight,
        totalHeight,
        slice: indexed ? totalOrIndices.subarray(start, end) : null
      };
    }
  };
}
