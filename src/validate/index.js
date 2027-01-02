// @ts-check

function defineSafe(obj, key, value) {
  if (key === '__proto__') Object.defineProperty(obj, key, { value, enumerable: true, writable: true, configurable: true });
  else obj[key] = value;
}

/** @typedef {{ path: string, code: string, message: string }} ValidationIssue */

export class ValidationError extends Error {
  /** @param {ValidationIssue[]} issues */
  constructor(issues) {
    super(issues.map((issue) => issue.path ? `${issue.path}: ${issue.message}` : issue.message).join('; '));
    this.name = 'ValidationError';
    this.code = 'validate.failed';
    this.issues = issues;
  }
}

const issue = (path, code, message) => ({ path, code, message });
const fail = (path, code, message) => ({ ok: false, issues: [issue(path, code, message)] });
const isPlainObject = (value) => value !== null && typeof value === 'object' && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
const childPath = (path, key) => typeof key === 'number' ? `${path}[${key}]` : path ? `${path}.${key}` : String(key);
const makeSchema = (check) => Object.freeze({ _parse: check });

/** Schema builders for runtime validation. */
export const v = Object.freeze({
  string({ min, max, pattern, trim = false } = {}) {
    return makeSchema((input, path) => {
      if (typeof input !== 'string') return fail(path, 'validate.type', 'Expected a string');
      const value = trim ? input.trim() : input;
      if (min !== undefined && value.length < min) return fail(path, 'validate.min', `Expected at least ${min} characters`);
      if (max !== undefined && value.length > max) return fail(path, 'validate.max', `Expected at most ${max} characters`);
      if (pattern) {
        if (pattern.global || pattern.sticky) pattern.lastIndex = 0;
        if (!pattern.test(value)) return fail(path, 'validate.pattern', 'String does not match the required pattern');
      }
      return { ok: true, value };
    });
  },
  number({ min, max, finite = true } = {}) {
    return makeSchema((input, path) => {
      if (typeof input !== 'number' || (finite && !Number.isFinite(input))) return fail(path, 'validate.type', 'Expected a finite number');
      if (min !== undefined && input < min) return fail(path, 'validate.min', `Expected a number at least ${min}`);
      if (max !== undefined && input > max) return fail(path, 'validate.max', `Expected a number at most ${max}`);
      return { ok: true, value: input };
    });
  },
  int({ min, max } = {}) {
    return makeSchema((input, path) => {
      if (!Number.isSafeInteger(input)) return fail(path, 'validate.integer', 'Expected a safe integer');
      if (min !== undefined && input < min) return fail(path, 'validate.min', `Expected an integer at least ${min}`);
      if (max !== undefined && input > max) return fail(path, 'validate.max', `Expected an integer at most ${max}`);
      return { ok: true, value: input };
    });
  },
  boolean() { return makeSchema((input, path) => typeof input === 'boolean' ? { ok: true, value: input } : fail(path, 'validate.type', 'Expected a boolean')); },
  literal(expected) { return makeSchema((input, path) => Object.is(input, expected) ? { ok: true, value: input } : fail(path, 'validate.literal', `Expected literal ${String(expected)}`)); },
  enumOf(values) {
    const allowed = [...values];
    return makeSchema((input, path) => allowed.includes(input) ? { ok: true, value: input } : fail(path, 'validate.enum', `Expected one of: ${allowed.map(String).join(', ')}`));
  },
  array(itemSchema, { min, max } = {}) {
    return makeSchema((input, path) => {
      if (!Array.isArray(input)) return fail(path, 'validate.type', 'Expected an array');
      if (min !== undefined && input.length < min) return fail(path, 'validate.min', `Expected at least ${min} items`);
      if (max !== undefined && input.length > max) return fail(path, 'validate.max', `Expected at most ${max} items`);
      const out = []; const issues = [];
      for (let i = 0; i < input.length; i++) { const parsed = itemSchema._parse(input[i], childPath(path, i)); if (parsed.ok) out.push(parsed.value); else issues.push(...parsed.issues); }
      return issues.length ? { ok: false, issues } : { ok: true, value: out };
    });
  },
  object(shape, { strict = false } = {}) {
    const keys = Object.keys(shape);
    return makeSchema((input, path) => {
      if (!isPlainObject(input)) return fail(path, 'validate.type', 'Expected a plain object');
      const issues = []; const out = {};
      for (const key of keys) {
        const has = Object.hasOwn(input, key);
        const parsed = shape[key]._parse(has ? input[key] : undefined, childPath(path, key));
        if (parsed.ok) { if (parsed.value !== undefined || has) defineSafe(out, key, parsed.value); }
        else issues.push(...parsed.issues);
      }
      if (strict) for (const key of Object.keys(input)) if (!Object.hasOwn(shape, key)) issues.push(issue(childPath(path, key), 'validate.unknown_key', 'Unknown key'));
      return issues.length ? { ok: false, issues } : { ok: true, value: out };
    });
  },
  record(valueSchema) {
    return makeSchema((input, path) => {
      if (!isPlainObject(input)) return fail(path, 'validate.type', 'Expected a plain object');
      const out = {}; const issues = [];
      for (const key of Object.keys(input)) { const parsed = valueSchema._parse(input[key], childPath(path, key)); if (parsed.ok) defineSafe(out, key, parsed.value); else issues.push(...parsed.issues); }
      return issues.length ? { ok: false, issues } : { ok: true, value: out };
    });
  },
  optional(schema, defaultValue) { return makeSchema((input, path) => input === undefined ? { ok: true, value: typeof defaultValue === 'function' ? defaultValue() : defaultValue } : schema._parse(input, path)); },
  nullable(schema) { return makeSchema((input, path) => input === null ? { ok: true, value: null } : schema._parse(input, path)); },
  union(schemas) {
    return makeSchema((input, path) => {
      const all = [];
      for (const schema of schemas) { const parsed = schema._parse(input, path); if (parsed.ok) return parsed; all.push(...parsed.issues); }
      return { ok: false, issues: [issue(path, 'validate.union', 'Value did not match any union variant'), ...all] };
    });
  },
  refine(schema, predicate, message, code = 'validate.refine') {
    return makeSchema((input, path) => { const parsed = schema._parse(input, path); if (!parsed.ok) return parsed; return predicate(parsed.value) ? parsed : fail(path, code, message); });
  },
  coerce: Object.freeze({
    string(options = {}) { const schema = v.string(options); return makeSchema((input, path) => schema._parse(String(input), path)); },
    number(options = {}) { const schema = v.number(options); return makeSchema((input, path) => { const value = typeof input === 'string' && input.trim() === '' ? NaN : Number(input); return schema._parse(value, path); }); },
    int(options = {}) { const schema = v.int(options); return makeSchema((input, path) => { const value = typeof input === 'string' && input.trim() === '' ? NaN : Number(input); return schema._parse(value, path); }); },
    boolean() { return makeSchema((input, path) => input === true || input === 'true' || input === '1' || input === 1 ? { ok: true, value: true } : input === false || input === 'false' || input === '0' || input === 0 ? { ok: true, value: false } : fail(path, 'validate.coerce', 'Expected an unambiguous boolean')); }
  }),
  transform(schema, mapper) { return makeSchema((input, path) => { const parsed = schema._parse(input, path); return parsed.ok ? { ok: true, value: mapper(parsed.value) } : parsed; }); },
  tuple(schemas) { return makeSchema((input, path) => { if (!Array.isArray(input) || input.length !== schemas.length) return fail(path, 'validate.tuple', `Expected tuple of length ${schemas.length}`); const out = []; const issues = []; for (let i = 0; i < schemas.length; i++) { const parsed = schemas[i]._parse(input[i], childPath(path, i)); if (parsed.ok) out.push(parsed.value); else issues.push(...parsed.issues); } return issues.length ? { ok: false, issues } : { ok: true, value: out }; }); },
  discriminatedUnion(key, variantsMap) {
    return makeSchema((input, path) => {
      if (!isPlainObject(input) || !Object.hasOwn(input, key)) return fail(childPath(path, key), 'validate.discriminator', 'Missing discriminator');
      const disc = input[key];
      if ((typeof disc !== 'string' && typeof disc !== 'number' && typeof disc !== 'symbol') || !Object.hasOwn(variantsMap, disc)) {
        return fail(childPath(path, key), 'validate.discriminator', 'Unknown discriminator');
      }
      return variantsMap[disc]._parse(input, path);
    });
  },
  uuid() { return v.refine(v.string(), value => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value), 'Expected an RFC 4122 UUID', 'validate.uuid'); },
  email() { return v.refine(v.string(), value => value.length <= 254 && /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(value), 'Expected an email address', 'validate.email'); },
  isoDate() { return v.refine(v.string(), value => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value); if (!m) return false; const year = Number(m[1]), month = Number(m[2]), day = Number(m[3]); const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0); const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]; return month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1]; }, 'Expected a real YYYY-MM-DD date', 'validate.iso_date'); }
});

/** @param {any} schema @param {unknown} input */
export function safeParse(schema, input) {
  const result = schema._parse(input, '');
  return result.ok ? { ok: true, value: result.value, issues: null } : { ok: false, value: null, issues: result.issues };
}

/** @param {any} schema @param {unknown} input */
export function parse(schema, input) { const result = safeParse(schema, input); if (!result.ok) throw new ValidationError(result.issues); return result.value; }
