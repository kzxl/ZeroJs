// @ts-check

const UNIT_MS = Object.freeze({
  ms: 1,
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
  w: 604_800_000,
});
const DURATION_TOKEN_RE = /(-?\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w)/gi;
const DAY_MS = 86_400_000;

/**
 * Parses a numeric ms value or compound duration string (e.g. `'1w2d3h4m5s250ms'`, `'0.5s'`, `'-5m'`).
 * @param {string | number} input
 * @returns {number}
 */
export function parseDuration(input) {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) throw new RangeError('Duration must be finite');
    return input;
  }
  if (typeof input !== 'string') throw new TypeError('Duration must be a string or number');
  const trimmed = input.trim();
  if (!trimmed) throw new RangeError('Duration string must not be empty');
  const neg = trimmed.startsWith('-');
  const body = neg ? trimmed.slice(1).trim() : trimmed;
  if (/^\d+(?:\.\d+)?$/.test(body)) return (neg ? -1 : 1) * Number(body);

  let total = 0;
  let matchedLen = 0;
  DURATION_TOKEN_RE.lastIndex = 0;
  /** @type {RegExpExecArray | null} */
  let m;
  while ((m = DURATION_TOKEN_RE.exec(body)) !== null) {
    if (m.index !== matchedLen && body.slice(matchedLen, m.index).trim() !== '') {
      throw new RangeError(`Invalid duration syntax: "${input}"`);
    }
    const unit = /** @type {keyof typeof UNIT_MS} */ (m[2].toLowerCase());
    total += Number(m[1]) * UNIT_MS[unit];
    matchedLen = DURATION_TOKEN_RE.lastIndex;
  }
  if (matchedLen === 0 || body.slice(matchedLen).trim() !== '') {
    throw new RangeError(`Invalid duration syntax: "${input}"`);
  }
  return neg ? -total : total;
}

/**
 * Formats milliseconds into a human-readable duration (e.g. `'1h 30m'` or `'1 hour 30 minutes'`).
 * @param {number} ms
 * @param {{ long?: boolean, maxParts?: number }} [options]
 * @returns {string}
 */
export function formatDuration(ms, { long = false, maxParts = 2 } = {}) {
  if (!Number.isFinite(ms)) throw new RangeError('Duration must be finite');
  const sign = ms < 0 ? '-' : '';
  let rem = Math.round(Math.abs(ms));
  if (rem === 0) return long ? '0 milliseconds' : '0ms';
  const defs = /** @type {const} */ ([
    ['w', 'week', 604_800_000],
    ['d', 'day', 86_400_000],
    ['h', 'hour', 3_600_000],
    ['m', 'minute', 60_000],
    ['s', 'second', 1000],
    ['ms', 'millisecond', 1],
  ]);
  /** @type {string[]} */
  const parts = [];
  for (const [short, label, unitMs] of defs) {
    if (rem < unitMs) continue;
    const count = Math.floor(rem / unitMs);
    rem %= unitMs;
    parts.push(long ? `${count} ${label}${count === 1 ? '' : 's'}` : `${count}${short}`);
    if (parts.length >= maxParts) break;
  }
  return sign + parts.join(' ');
}

/** @typedef {{ minutes: Set<number>, hours: Set<number>, doms: Set<number>, months: Set<number>, dows: Set<number>, domWild: boolean, dowWild: boolean }} ParsedCron */

/** @param {string} field @param {number} min @param {number} max @param {boolean} isDow */
function parseCronField(field, min, max, isDow) {
  const wild = field === '*';
  /** @type {Set<number>} */
  const values = new Set();
  const norm = (/** @type {number} */ n) => (isDow && n === 7 ? 0 : n);
  for (const part of field.split(',')) {
    const [rangePart, stepPart] = part.split('/');
    const step = stepPart === undefined ? 1 : Number(stepPart);
    if (!Number.isInteger(step) || step < 1) throw new RangeError(`Invalid cron step: "${part}"`);
    let start = min;
    let end = max;
    if (rangePart !== '*') {
      const dash = rangePart.indexOf('-');
      if (dash >= 0) {
        start = Number(rangePart.slice(0, dash));
        end = Number(rangePart.slice(dash + 1));
      } else {
        start = Number(rangePart);
        end = stepPart === undefined ? start : max;
      }
    }
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < min || end > (isDow ? 7 : max) || start > end) {
      throw new RangeError(`Invalid cron field value: "${part}"`);
    }
    for (let v = start; v <= end; v += step) values.add(norm(v));
  }
  return { values, wild };
}

/**
 * Parses a standard 5-field UTC cron expression (`minute hour dom month dow`).
 * @param {string} expr
 * @returns {ParsedCron}
 */
export function parseCron(expr) {
  if (typeof expr !== 'string') throw new TypeError('Cron expression must be a string');
  const fields = expr.trim().split(/\s+/);
  if (fields.length !== 5) throw new RangeError('Cron expression must have exactly 5 fields');
  const minF = parseCronField(fields[0], 0, 59, false);
  const hrF = parseCronField(fields[1], 0, 23, false);
  const domF = parseCronField(fields[2], 1, 31, false);
  const monF = parseCronField(fields[3], 1, 12, false);
  const dowF = parseCronField(fields[4], 0, 6, true);
  return {
    minutes: minF.values,
    hours: hrF.values,
    doms: domF.values,
    months: monF.values,
    dows: dowF.values,
    domWild: domF.wild,
    dowWild: dowF.wild,
  };
}

/** @param {ParsedCron} cron @param {Date} date */
function dayMatches(cron, date) {
  const domOk = cron.doms.has(date.getUTCDate());
  const dowOk = cron.dows.has(date.getUTCDay());
  if (!cron.domWild && !cron.dowWild) return domOk || dowOk;
  return domOk && dowOk;
}

/** @param {Date | number} value @returns {number} */
function toMs(value) {
  return value instanceof Date ? value.getTime() : value;
}

/**
 * Tests whether a UTC date or timestamp matches a 5-field cron expression.
 * @param {ParsedCron | string} cronOrExpr
 * @param {Date | number} dateOrMs
 * @returns {boolean}
 */
export function matchesCron(cronOrExpr, dateOrMs) {
  const cron = typeof cronOrExpr === 'string' ? parseCron(cronOrExpr) : cronOrExpr;
  const date = new Date(toMs(dateOrMs));
  return (
    cron.months.has(date.getUTCMonth() + 1) &&
    dayMatches(cron, date) &&
    cron.hours.has(date.getUTCHours()) &&
    cron.minutes.has(date.getUTCMinutes())
  );
}

/**
 * Computes the strictly next UTC `Date` matching a 5-field cron expression.
 * @param {ParsedCron | string} cronOrExpr
 * @param {Date | number} [from]
 * @param {{ maxYears?: number }} [options]
 * @returns {Date | null}
 */
export function nextCronDate(cronOrExpr, from = Date.now(), { maxYears = 4 } = {}) {
  const cron = typeof cronOrExpr === 'string' ? parseCron(cronOrExpr) : cronOrExpr;
  const startMs = Math.floor(toMs(from) / 60_000) * 60_000 + 60_000;
  const limitYear = new Date(startMs).getUTCFullYear() + maxYears;
  const d = new Date(startMs);
  while (d.getUTCFullYear() <= limitYear) {
    if (!cron.months.has(d.getUTCMonth() + 1)) {
      d.setUTCMonth(d.getUTCMonth() + 1, 1);
      d.setUTCHours(0, 0, 0, 0);
      continue;
    }
    if (!dayMatches(cron, d)) {
      d.setUTCDate(d.getUTCDate() + 1);
      d.setUTCHours(0, 0, 0, 0);
      continue;
    }
    if (!cron.hours.has(d.getUTCHours())) {
      d.setUTCHours(d.getUTCHours() + 1, 0, 0, 0);
      continue;
    }
    if (!cron.minutes.has(d.getUTCMinutes())) {
      d.setUTCMinutes(d.getUTCMinutes() + 1, 0, 0);
      continue;
    }
    return new Date(d.getTime());
  }
  return null;
}

/**
 * Deterministic injectable fake clock for tests and simulations.
 * @param {number} [initialMs]
 */
export function createFakeClock(initialMs = 0) {
  let current = Number(initialMs);
  if (!Number.isFinite(current)) throw new RangeError('initialMs must be finite');
  return {
    now() { return current; },
    /** @param {number} ms */
    advance(ms) {
      if (!Number.isFinite(ms)) throw new RangeError('advance ms must be finite');
      current += ms;
      return current;
    },
    /** @param {number} ms */
    set(ms) {
      if (!Number.isFinite(ms)) throw new RangeError('clock ms must be finite');
      current = ms;
      return current;
    },
    iso() { return new Date(current).toISOString(); },
  };
}

/** @param {Date | number} dateOrMs @returns {number} */
export function startOfDayUtc(dateOrMs) {
  const d = new Date(toMs(dateOrMs));
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** @param {Date | number} dateOrMs @param {number} days @returns {number} */
export function addDaysUtc(dateOrMs, days) {
  return toMs(dateOrMs) + Math.trunc(days) * DAY_MS;
}

/** @param {Date | number} a @param {Date | number} b @returns {number} */
export function diffDaysUtc(a, b) {
  return Math.round((startOfDayUtc(b) - startOfDayUtc(a)) / DAY_MS);
}

/** @param {Date | number} dateOrMs @returns {string} */
export function formatIsoDate(dateOrMs) {
  const d = new Date(toMs(dateOrMs));
  const y = String(d.getUTCFullYear()).padStart(4, '0');
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
