// @ts-check
import { RingDeque } from '../collections/index.js';

export const LOG_LEVELS = Object.freeze({ trace: 10, debug: 20, info: 30, warn: 40, error: 50, silent: 100 });
export const DEFAULT_REDACT_KEYS = Object.freeze(['password', 'passwd', 'token', 'accessToken', 'refreshToken', 'secret', 'authorization', 'cookie', 'apiKey', 'privateKey']);
const isPlain = (value) => value !== null && typeof value === 'object' && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

/** @param {unknown} value @param {Set<string>} [keysSet] */
export function redactObject(value, keysSet = new Set(DEFAULT_REDACT_KEYS.map((key) => key.toLowerCase()))) {
  const seen = new WeakMap();
  /** @param {unknown} item @returns {unknown} */
  function visit(item) {
    if (item === null || typeof item !== 'object') return item;
    const prior = seen.get(item); if (prior !== undefined) return prior;
    if (Array.isArray(item)) { const out = []; seen.set(item, out); for (const entry of item) out.push(visit(entry)); return out; }
    if (item instanceof Error) {
      const out = { name: item.name, message: item.message };
      seen.set(item, out);
      if ('code' in item) out.code = /** @type {Error & {code?: unknown}} */ (item).code;
      for (const key of Object.keys(item)) out[key] = keysSet.has(key.toLowerCase()) ? '[REDACTED]' : visit(/** @type {Record<string, unknown>} */ (item)[key]);
      return out;
    }
    if (!isPlain(item)) return item;
    const out = {}; seen.set(item, out);
    for (const key of Object.keys(item)) out[key] = keysSet.has(key.toLowerCase()) ? '[REDACTED]' : visit(/** @type {Record<string, unknown>} */ (item)[key]);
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
  const activeSink = sink ?? { write(record) { const output = JSON.stringify(record); if (record.level === 'error') console.error(output); else if (record.level === 'warn') console.warn(output); else console.log(output); } };
  const keys = new Set(redactKeys.map((key) => key.toLowerCase()));
  /** @param {keyof typeof LOG_LEVELS} method @param {string} msg @param {unknown} [data] @param {Record<string, unknown> | null} [extra] */
  function emit(method, msg, data, extra) {
    if (LOG_LEVELS[method] < LOG_LEVELS[current]) return;
    const merged = { ...(fields ?? {}), ...(extra ?? {}) };
    const record = { ts: now(), level: method, name, msg, ...(Object.keys(merged).length ? merged : {}), ...(data !== undefined ? { data: redactObject(data, keys) } : {}) };
    activeSink.write(record);
  }
  const logger = {
    trace(msg, data) { emit('trace', msg, data, fields); }, debug(msg, data) { emit('debug', msg, data, fields); }, info(msg, data) { emit('info', msg, data, fields); }, warn(msg, data) { emit('warn', msg, data, fields); }, error(msg, data) { emit('error', msg, data, fields); },
    child(extraFields) { return createLogger({ level: current, name, fields: { ...(fields ?? {}), ...extraFields }, sink: activeSink, now, redactKeys }); },
    setLevel(next) { if (!(next in LOG_LEVELS)) throw new RangeError('Invalid log level'); current = next; },
    get level() { return current; },
  };
  return logger;
}
