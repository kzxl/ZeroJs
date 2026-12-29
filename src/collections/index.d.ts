export type OverflowMode = 'grow' | 'drop-oldest' | 'throw';
export class RingDeque<T> implements Iterable<T> {
  constructor(options?: { initialCapacity?: number; maxCapacity?: number; overflow?: OverflowMode });
  readonly size: number; readonly capacity: number; readonly isEmpty: boolean;
  push(value: T): number; pushFront(value: T): number; shift(): T | undefined; pop(): T | undefined;
  peek(): T | undefined; peekBack(): T | undefined; clear(): void; toArray(): T[]; [Symbol.iterator](): Iterator<T>;
}
export interface CacheStats { hits: number; misses: number; evictions: number; expirations: number; size: number }
export class LruTtlCache<K = unknown, V = unknown> {
  constructor(options?: { maxSize?: number; ttlMs?: number; now?: () => number });
  readonly size: number; get(key: K): V | undefined; set(key: K, value: V, ttlMs?: number): this;
  has(key: K): boolean; delete(key: K): boolean; clear(): void; prune(): number; stats(): CacheStats;
}
