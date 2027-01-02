import { KeyedMutex } from '../async/index.js';
import type { StorageBackend } from '../storage/index.js';

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterMs: number;
}
export interface RateLimiter {
  check(key: string, cost?: number): Promise<RateLimitResult>;
  reset(key: string): Promise<void>;
}
export interface SlidingWindowOptions {
  backend?: StorageBackend;
  limit: number;
  windowMs: number;
  prefix?: string;
  now?: () => number;
  lock?: KeyedMutex;
}
export interface GcraOptions {
  backend?: StorageBackend;
  ratePerSec: number;
  burst?: number;
  prefix?: string;
  now?: () => number;
  lock?: KeyedMutex;
}
export function createSlidingWindowLimiter(options: SlidingWindowOptions): RateLimiter;
export function createGcraLimiter(options: GcraOptions): RateLimiter;
export function rateLimitHeaders(result: RateLimitResult): Record<string, string>;
