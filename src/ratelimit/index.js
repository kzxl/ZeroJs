// @ts-check
import { KeyedMutex } from '../async/index.js';
import { createMemoryBackend } from '../storage/index.js';

/** @typedef {{ allowed: boolean, limit: number, remaining: number, resetAtMs: number, retryAfterMs: number }} RateLimitResult */

/** @param {any} backend @param {string} key @param {string} value @param {number} ttlSec */
async function putWithOptionalTtl(backend, key, value, ttlSec) {
  if (backend.hasMetadata) {
    await backend.put(key, value, { expirationTtl: Math.max(1, Math.ceil(ttlSec)) });
  } else {
    await backend.put(key, value);
  }
}

/**
 * Storage-backed approximate Sliding Window rate limiter (works on Memory or Edge KV).
 * @param {{ backend?: any, limit: number, windowMs: number, prefix?: string, now?: () => number, lock?: KeyedMutex }} options
 */
export function createSlidingWindowLimiter({
  backend = createMemoryBackend(),
  limit,
  windowMs,
  prefix = 'rl:sw:',
  now = () => Date.now(),
  lock = new KeyedMutex(),
}) {
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError('limit must be a positive integer');
  if (!Number.isFinite(windowMs) || windowMs <= 0) throw new RangeError('windowMs must be positive');

  return {
    /** @param {string} key @param {number} [cost] @returns {Promise<RateLimitResult>} */
    async check(key, cost = 1) {
      if (!Number.isFinite(cost) || cost < 0) throw new RangeError('cost must be non-negative');
      return lock.run(key, async () => {
        const ts = now();
        const storageKey = `${prefix}${key}`;
        const curWindow = Math.floor(ts / windowMs);
        const elapsedRatio = (ts - curWindow * windowMs) / windowMs;
        const resetAtMs = (curWindow + 1) * windowMs;

        let prevCount = 0;
        let curCount = 0;
        let storedWindow = curWindow;
        const raw = await backend.get(storageKey);
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            storedWindow = parsed.w;
            if (storedWindow === curWindow) {
              prevCount = Number(parsed.p) || 0;
              curCount = Number(parsed.c) || 0;
            } else if (storedWindow === curWindow - 1) {
              prevCount = Number(parsed.c) || 0;
              curCount = 0;
            }
          } catch { /* treat corrupt record as empty */ }
        }

        const weighted = prevCount * (1 - elapsedRatio) + curCount;
        if (weighted + cost > limit) {
          const retryAfterMs = Math.max(0, Math.ceil(resetAtMs - ts));
          return {
            allowed: false,
            limit,
            remaining: Math.max(0, Math.floor(limit - weighted)),
            resetAtMs,
            retryAfterMs,
          };
        }

        const nextCur = curCount + cost;
        await putWithOptionalTtl(
          backend,
          storageKey,
          JSON.stringify({ w: curWindow, p: prevCount, c: nextCur }),
          (windowMs * 2) / 1000,
        );
        const nextWeighted = prevCount * (1 - elapsedRatio) + nextCur;
        return {
          allowed: true,
          limit,
          remaining: Math.max(0, Math.floor(limit - nextWeighted)),
          resetAtMs,
          retryAfterMs: 0,
        };
      });
    },
    /** @param {string} key */
    async reset(key) {
      await backend.delete(`${prefix}${key}`);
    },
  };
}

/**
 * Storage-backed GCRA (Generic Cell Rate Algorithm) limiter using a single TAT timestamp per key.
 * @param {{ backend?: any, ratePerSec: number, burst?: number, prefix?: string, now?: () => number, lock?: KeyedMutex }} options
 */
export function createGcraLimiter({
  backend = createMemoryBackend(),
  ratePerSec,
  burst = 1,
  prefix = 'rl:gcra:',
  now = () => Date.now(),
  lock = new KeyedMutex(),
}) {
  if (!Number.isFinite(ratePerSec) || ratePerSec <= 0) throw new RangeError('ratePerSec must be positive');
  if (!Number.isInteger(burst) || burst < 1) throw new RangeError('burst must be a positive integer');
  const emissionIntervalMs = 1000 / ratePerSec;
  const delayVariationMs = emissionIntervalMs * burst;

  return {
    /** @param {string} key @param {number} [cost] @returns {Promise<RateLimitResult>} */
    async check(key, cost = 1) {
      if (!Number.isFinite(cost) || cost < 0) throw new RangeError('cost must be non-negative');
      return lock.run(key, async () => {
        const ts = now();
        const storageKey = `${prefix}${key}`;
        const raw = await backend.get(storageKey);
        const tat = raw ? Number(raw) : ts;
        const baseTat = Number.isFinite(tat) && tat > ts ? tat : ts;
        const incrementMs = emissionIntervalMs * cost;
        const newTat = baseTat + incrementMs;
        const allowAt = newTat - delayVariationMs;

        if (allowAt > ts) {
          const retryAfterMs = Math.ceil(allowAt - ts);
          return {
            allowed: false,
            limit: burst,
            remaining: 0,
            resetAtMs: Math.ceil(baseTat),
            retryAfterMs,
          };
        }

        await putWithOptionalTtl(
          backend,
          storageKey,
          String(newTat),
          Math.max(1, (newTat - ts) / 1000),
        );
        const remaining = Math.max(0, Math.floor((delayVariationMs - (newTat - ts)) / emissionIntervalMs));
        return {
          allowed: true,
          limit: burst,
          remaining,
          resetAtMs: Math.ceil(newTat),
          retryAfterMs: 0,
        };
      });
    },
    /** @param {string} key */
    async reset(key) {
      await backend.delete(`${prefix}${key}`);
    },
  };
}

/**
 * Formats standard HTTP rate-limit response headers (`X-RateLimit-*` and `Retry-After`).
 * @param {RateLimitResult} result
 * @returns {Record<string, string>}
 */
export function rateLimitHeaders(result) {
  /** @type {Record<string, string>} */
  const headers = {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(Math.ceil(result.resetAtMs / 1000)),
  };
  if (!result.allowed) {
    headers['Retry-After'] = String(Math.max(1, Math.ceil(result.retryAfterMs / 1000)));
  }
  return headers;
}
