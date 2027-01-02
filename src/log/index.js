// @ts-check
import { RingDeque } from '../collections/index.js';

export const LOG_LEVELS = Object.freeze({ trace: 10, debug: 20, info: 30, warn: 40, error: 50, silent: 100 });
export const DEFAULT_REDACT_KEYS = Object.freeze(['password', 'passwd', 'token', 'accessToken', 'refreshToken', 'secret', 'authorization', 'cookie', 'apiKey', 'privateKey']);
const isPlain = (value) => value !== null && typeof value === 'object' && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

/** @param {Record<string, unknown>} obj @param {string} key @param {unknown} value */
function defineSafe(obj, key, value) {
  if (key === '__proto__') Object.defineProperty(obj, key, { value, enumerable: true, writable: true, configurable: true });
  else obj[key] = value;
}

/** @param {unknown} value @returns {string} */
function safeJsonStringify(value) {
  const seen = new WeakSet();
  return JSON.stringify(value, (_key, item) => {
    if (typeof item === 'bigint') return item.toString(10);
    if (item !== null && typeof item === 'object') {
      if (seen.has(item)) return '[Circular]';
      seen.add(item);
    }
    return item;
  });
}

/** @param {unknown} value @param {Set<string>} [keysSet] */
export function redactObject(value, keysSet = new Set(DEFAULT_REDACT_KEYS.map((key) => key.toLowerCase()))) {
  const seen = new WeakMap();
  /** @param {unknown} item @returns {unknown} */
  function visit(item) {
    if (item === null || typeof item !== 'object') return item;
    const prior = seen.get(item); if (prior !== undefined) return prior;
    if (Array.isArray(item)) { const out = []; seen.set(item, out); for (const entry of item) out.push(visit(entry)); return out; }
    if (item instanceof Error) {
      /** @type {Record<string, unknown>} */
      const out = { name: item.name, message: item.message };
      seen.set(item, out);
      if ('code' in item) {
        const code = /** @type {Error & { code?: unknown }} */ (item).code;
        out.code = keysSet.has('code') ? '[REDACTED]' : code;
      }
      if ('cause' in item && item.cause !== undefined) {
        out.cause = visit(item.cause);
      }
      for (const key of Object.keys(item)) {
        defineSafe(out, key, keysSet.has(key.toLowerCase()) ? '[REDACTED]' : visit(/** @type {Record<string, unknown>} */ (item)[key]));
      }
      return out;
    }
    if (!isPlain(item)) return item;
    /** @type {Record<string, unknown>} */
    const out = {};
    seen.set(item, out);
    for (const key of Object.keys(item)) {
      defineSafe(out, key, keysSet.has(key.toLowerCase()) ? '[REDACTED]' : visit(/** @type {Record<string, unknown>} */ (item)[key]));
    }
    return out;
  }
  return visit(value);
}

/** @param {number} [maxEntries] */
export function createMemorySink(maxEntries = 200) {
  if (!Number.isInteger(maxEntries) || maxEntries < 1) throw new RangeError('maxEntries must be a positive integer');
  const deque = new RingDeque({ maxCapacity: maxEntries, overflow: 'drop-oldest' });
  return { write(record) { deque.push(record); }, entries() { return deque.toArray(); }, clear() { deque.clear(); }, get size() { return deque.size; } };
}

/** @param {{ level?: keyof typeof LOG_LEVELS, name?: string, fields?: Record<string, unknown> | null, sink?: { write(record: Record<string, unknown>): void } | null, now?: () => number, redactKeys?: readonly string[] }} [options] */
export function createLogger({ level = 'info', name = '', fields = null, sink = null, now = () => Date.now(), redactKeys = DEFAULT_REDACT_KEYS } = {}) {
  let current = level;
  const activeSink = sink ?? {
    write(record) {
      const output = safeJsonStringify(record);
      if (record.level === 'error') console.error(output);
      else if (record.level === 'warn') console.warn(output);
      else console.log(output);
    }
  };
  const keys = new Set(redactKeys.map((key) => key.toLowerCase()));
  /** @param {keyof typeof LOG_LEVELS} method @param {string} msg @param {unknown} [data] */
  function emit(method, msg, data) {
    if (LOG_LEVELS[method] < LOG_LEVELS[current]) return;
    const redactedFields = fields && Object.keys(fields).length
      ? /** @type {Record<string, unknown>} */ (redactObject(fields, keys))
      : null;
    /** @type {Record<string, unknown>} */
    const record = redactedFields ? { ...redactedFields } : {};
    // Assign reserved metadata AFTER fields so child/default fields cannot spoof ts/level/name/msg.
    record.ts = now();
    record.level = method;
    record.name = name;
    record.msg = msg;
    if (data !== undefined) record.data = redactObject(data, keys);
    activeSink.write(record);
  }
  const logger = {
    trace(msg, data) { emit('trace', msg, data); },
    debug(msg, data) { emit('debug', msg, data); },
    info(msg, data) { emit('info', msg, data); },
    warn(msg, data) { emit('warn', msg, data); },
    error(msg, data) { emit('error', msg, data); },
    child(extraFields) { return createLogger({ level: current, name, fields: { ...(fields ?? {}), ...extraFields }, sink: activeSink, now, redactKeys }); },
    setLevel(next) { if (!(next in LOG_LEVELS)) throw new RangeError('Invalid log level'); current = next; },
    get level() { return current; },
  };
  return logger;
}
