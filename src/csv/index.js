// @ts-check

const FORMULA_LEAD_RE = /^[=+\-@\t\r]/;

/** @param {Record<string, string>} obj @param {string} key @param {string} value */
function defineSafe(obj, key, value) {
  if (key === '__proto__') Object.defineProperty(obj, key, { value, enumerable: true, writable: true, configurable: true });
  else obj[key] = value;
}

/**
 * Maps a string row array to an object using header names (prototype-safe).
 * @param {string[]} headerRow
 * @param {string[]} values
 * @returns {Record<string, string>}
 */
function rowToObject(headerRow, values) {
  /** @type {Record<string, string>} */
  const obj = {};
  for (let i = 0; i < headerRow.length; i += 1) {
    defineSafe(obj, headerRow[i], i < values.length ? values[i] : '');
  }
  return obj;
}

/**
 * Creates a stateful RFC 4180 CSV incremental parser.
 * @param {{ delimiter?: string, skipEmptyLines?: boolean, trim?: boolean }} options
 */
function createRowParser({ delimiter = ',', skipEmptyLines = true, trim = false }) {
  if (typeof delimiter !== 'string' || delimiter.length !== 1) {
    throw new RangeError('delimiter must be a single character');
  }
  const delimCode = delimiter.charCodeAt(0);
  let field = '';
  /** @type {string[]} */
  let row = [];
  let inQuotes = false;
  let afterQuote = false;
  let seenCr = false;
  let started = false;

  /** @param {string} chunk @param {(r: string[]) => void} onRow */
  function feed(chunk, onRow) {
    let i = 0;
    if (!started && chunk.length > 0) {
      started = true;
      if (chunk.charCodeAt(0) === 0xfeff) i = 1;
    }
    for (; i < chunk.length; i += 1) {
      const ch = chunk[i];
      const code = chunk.charCodeAt(i);
      if (seenCr) {
        seenCr = false;
        if (code === 10) continue;
      }
      if (inQuotes) {
        if (code === 34) {
          if (i + 1 < chunk.length && chunk.charCodeAt(i + 1) === 34) {
            field += '"';
            i += 1;
          } else {
            inQuotes = false;
            afterQuote = true;
          }
        } else {
          field += ch;
        }
        continue;
      }
      if (afterQuote) {
        if (code === 34) {
          // Handle `""` split across streaming chunks.
          field += '"';
          inQuotes = true;
          afterQuote = false;
          continue;
        }
        afterQuote = false;
      }
      if (code === 34 && field.length === 0) {
        inQuotes = true;
      } else if (code === delimCode) {
        row.push(trim ? field.trim() : field);
        field = '';
      } else if (code === 13 || code === 10) {
        if (code === 13) seenCr = true;
        row.push(trim ? field.trim() : field);
        field = '';
        if (!skipEmptyLines || row.length > 1 || row[0] !== '') {
          onRow(row);
        }
        row = [];
      } else {
        field += ch;
      }
    }
  }

  /** @param {(r: string[]) => void} onRow */
  function end(onRow) {
    if (inQuotes || afterQuote || field.length > 0 || row.length > 0) {
      row.push(trim ? field.trim() : field);
      field = '';
      if (!skipEmptyLines || row.length > 1 || row[0] !== '') {
        onRow(row);
      }
      row = [];
    }
  }

  return { feed, end };
}

/**
 * Parses an RFC 4180 CSV string (strips UTF-8 BOM, supports quoted fields & embedded newlines).
 * @param {string} text
 * @param {{ delimiter?: string, headers?: boolean, skipEmptyLines?: boolean, trim?: boolean }} [options]
 * @returns {string[][] | Record<string, string>[]}
 */
export function parseCsv(text, { delimiter = ',', headers = false, skipEmptyLines = true, trim = false } = {}) {
  if (typeof text !== 'string') throw new TypeError('Expected CSV string');
  /** @type {string[][]} */
  const rows = [];
  const parser = createRowParser({ delimiter, skipEmptyLines, trim });
  parser.feed(text, (r) => rows.push(r));
  parser.end((r) => rows.push(r));
  if (!headers) return rows;
  if (rows.length === 0) return [];
  const headerRow = rows[0];
  /** @type {Record<string, string>[]} */
  const out = new Array(rows.length - 1);
  for (let i = 1; i < rows.length; i += 1) {
    out[i - 1] = rowToObject(headerRow, rows[i]);
  }
  return out;
}

/**
 * Escapes one CSV cell per RFC 4180 with optional formula-injection neutralization.
 * @param {unknown} value
 * @param {string} delimiter
 * @param {boolean} sanitizeFormula
 * @returns {string}
 */
function formatCell(value, delimiter, sanitizeFormula) {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (sanitizeFormula && FORMULA_LEAD_RE.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(delimiter) || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serializes rows (arrays or objects) to RFC 4180 CSV with optional UTF-8 BOM and formula defense.
 * @param {readonly (readonly unknown[] | Record<string, unknown>)[]} rows
 * @param {{ delimiter?: string, headers?: readonly string[], bom?: boolean, lineEnding?: string, sanitizeFormula?: boolean }} [options]
 * @returns {string}
 */
export function stringifyCsv(rows, {
  delimiter = ',',
  headers,
  bom = false,
  lineEnding = '\r\n',
  sanitizeFormula = false,
} = {}) {
  if (typeof delimiter !== 'string' || delimiter.length !== 1) {
    throw new RangeError('delimiter must be a single character');
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    if (headers && headers.length > 0) {
      return (bom ? '\ufeff' : '') + headers.map((h) => formatCell(h, delimiter, sanitizeFormula)).join(delimiter);
    }
    return bom ? '\ufeff' : '';
  }
  /** @type {string[]} */
  const lines = [];
  const first = rows[0];
  const isObj = !Array.isArray(first) && first !== null && typeof first === 'object';
  const cols = headers ?? (isObj ? Object.keys(first) : undefined);

  if (cols && cols.length > 0) {
    lines.push(cols.map((h) => formatCell(h, delimiter, sanitizeFormula)).join(delimiter));
  }
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (Array.isArray(row)) {
      lines.push(row.map((v) => formatCell(v, delimiter, sanitizeFormula)).join(delimiter));
    } else if (row && typeof row === 'object' && cols) {
      const obj = /** @type {Record<string, unknown>} */ (row);
      lines.push(cols.map((k) => formatCell(Object.hasOwn(obj, k) ? obj[k] : '', delimiter, sanitizeFormula)).join(delimiter));
    }
  }
  return (bom ? '\ufeff' : '') + lines.join(lineEnding);
}

/**
 * Streaming RFC 4180 CSV parser transform over byte or string chunks.
 * @param {{ delimiter?: string, headers?: boolean, skipEmptyLines?: boolean, trim?: boolean }} [options]
 * @returns {TransformStream<Uint8Array | string, string[] | Record<string, string>>}
 */
export function parseCsvStream({ delimiter = ',', headers = false, skipEmptyLines = true, trim = false } = {}) {
  const decoder = new TextDecoder('utf-8');
  const parser = createRowParser({ delimiter, skipEmptyLines, trim });
  /** @type {string[] | null} */
  let headerRow = null;

  /** @param {string[]} row @param {TransformStreamDefaultController<string[] | Record<string, string>>} controller */
  const emit = (row, controller) => {
    if (!headers) {
      controller.enqueue(row);
      return;
    }
    if (headerRow === null) {
      headerRow = row;
      return;
    }
    controller.enqueue(rowToObject(headerRow, row));
  };

  return new TransformStream({
    transform(chunk, controller) {
      const text = typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
      parser.feed(text, (r) => emit(r, controller));
    },
    flush(controller) {
      const tail = decoder.decode();
      if (tail) parser.feed(tail, (r) => emit(r, controller));
      parser.end((r) => emit(r, controller));
    },
  });
}
