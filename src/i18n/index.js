// @ts-check

const INTERP_RE = /\{([a-zA-Z0-9_.-]+)\}/g;

/**
 * Own-property-only dotted key lookup (blocks prototype traversal).
 * @param {Record<string, any> | undefined} dict
 * @param {string} key
 * @returns {unknown}
 */
function lookupPath(dict, key) {
  if (!dict || typeof dict !== 'object') return undefined;
  if (Object.hasOwn(dict, key)) return dict[key];
  const parts = key.split('.');
  /** @type {any} */
  let cur = dict;
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (cur === null || typeof cur !== 'object' || !Object.hasOwn(cur, part)) return undefined;
    cur = cur[part];
  }
  return cur;
}

/** @param {string} loc @param {number} count */
function defaultPluralForm(loc, count) {
  if (count === 0) return 'zero';
  if (loc.startsWith('vi')) return 'other';
  return count === 1 ? 'one' : 'other';
}

/** @param {Record<string, any>} target @param {Record<string, any>} source */
function deepMergeSafe(target, source) {
  for (const key of Object.keys(source)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    const sv = source[key];
    const tv = Object.hasOwn(target, key) ? target[key] : undefined;
    if (sv && typeof sv === 'object' && !Array.isArray(sv) && tv && typeof tv === 'object' && !Array.isArray(tv)) {
      deepMergeSafe(tv, sv);
    } else if (sv && typeof sv === 'object' && !Array.isArray(sv)) {
      target[key] = deepMergeSafe({}, sv);
    } else {
      target[key] = sv;
    }
  }
  return target;
}

/**
 * Lightweight, zero-dependency, prototype-safe i18n translator with nested keys,
 * `{param}` interpolation, plural rules, and locale fallback.
 *
 * @param {{
 *   locale?: string,
 *   fallbackLocale?: string,
 *   messages?: Record<string, Record<string, any>>,
 *   pluralRules?: (locale: string, count: number) => string
 * }} [options]
 */
export function createTranslator({
  locale = 'vi',
  fallbackLocale = 'en',
  messages = {},
  pluralRules = defaultPluralForm,
} = {}) {
  let currentLocale = locale;
  /** @type {Map<string, Record<string, any>>} */
  const catalog = new Map();

  for (const [loc, dict] of Object.entries(messages)) {
    if (dict && typeof dict === 'object') catalog.set(loc, deepMergeSafe({}, dict));
  }

  /** @param {string} key @param {string} [loc] */
  function resolve(key, loc = currentLocale) {
    const primary = lookupPath(catalog.get(loc), key);
    if (primary !== undefined) return { value: primary, usedLocale: loc };
    if (fallbackLocale && fallbackLocale !== loc) {
      const fb = lookupPath(catalog.get(fallbackLocale), key);
      if (fb !== undefined) return { value: fb, usedLocale: fallbackLocale };
    }
    return { value: undefined, usedLocale: loc };
  }

  return {
    get locale() { return currentLocale; },
    /** @param {string} nextLocale */
    setLocale(nextLocale) {
      currentLocale = String(nextLocale);
    },
    /** @param {string} loc @param {Record<string, any>} dict */
    addMessages(loc, dict) {
      if (!dict || typeof dict !== 'object') throw new TypeError('messages dictionary must be an object');
      const existing = catalog.get(loc) ?? {};
      catalog.set(loc, deepMergeSafe(existing, dict));
    },
    /** @param {string} key @param {string} [loc] */
    has(key, loc = currentLocale) {
      return resolve(key, loc).value !== undefined;
    },
    /** @param {string} key @param {Record<string, unknown>} [params] */
    t(key, params) {
      const { value, usedLocale } = resolve(key);
      if (value === undefined) return key;
      let template = '';
      if (typeof value === 'string') {
        template = value;
      } else if (value && typeof value === 'object') {
        const obj = /** @type {Record<string, unknown>} */ (value);
        const count = typeof params?.count === 'number' ? params.count : 1;
        const form = pluralRules(usedLocale, count);
        const chosen = Object.hasOwn(obj, form)
          ? obj[form]
          : Object.hasOwn(obj, 'other')
            ? obj.other
            : undefined;
        template = typeof chosen === 'string' ? chosen : key;
      } else {
        template = String(value);
      }
      if (!params) return template;
      return template.replace(INTERP_RE, (full, name) =>
        Object.hasOwn(params, name) ? String(params[name]) : full,
      );
    },
  };
}

/**
 * Deterministic relative-time formatter (`vi` and `en`) without `Intl` overhead.
 * Negative `deltaMs` means past; positive means future.
 * @param {number} deltaMs
 * @param {{ locale?: string, short?: boolean }} [options]
 * @returns {string}
 */
export function formatRelativeTime(deltaMs, { locale = 'vi', short = false } = {}) {
  if (!Number.isFinite(deltaMs)) throw new RangeError('deltaMs must be finite');
  const isVi = locale.toLowerCase().startsWith('vi');
  const abs = Math.abs(deltaMs);
  const future = deltaMs > 0;

  if (abs < 5000) return isVi ? (short ? 'vừa xong' : 'vừa mới đây') : 'just now';

  const units = /** @type {const} */ ([
    [31_536_000_000, 'năm', 'y', 'year'],
    [2_592_000_000, 'tháng', 'mo', 'month'],
    [604_800_000, 'tuần', 'w', 'week'],
    [86_400_000, 'ngày', 'd', 'day'],
    [3_600_000, 'giờ', 'h', 'hour'],
    [60_000, 'phút', 'm', 'minute'],
    [1000, 'giây', 's', 'second'],
  ]);
  for (const [unitMs, viLabel, shortUnit, enLabel] of units) {
    if (abs >= unitMs || unitMs === 1000) {
      const n = Math.max(1, Math.floor(abs / unitMs));
      if (isVi) {
        if (short) return future ? `sau ${n}${shortUnit}` : `${n}${shortUnit} trước`;
        return future ? `trong ${n} ${viLabel}` : `${n} ${viLabel} trước`;
      }
      if (short) return future ? `in ${n}${shortUnit}` : `${n}${shortUnit} ago`;
      const word = n === 1 ? enLabel : `${enLabel}s`;
      return future ? `in ${n} ${word}` : `${n} ${word} ago`;
    }
  }
  return isVi ? 'vừa xong' : 'just now';
}
