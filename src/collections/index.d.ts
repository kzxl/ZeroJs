export type OverflowMode = 'grow' | 'drop-oldest' | 'throw';
export class RingDeque<T> implements Iterable<T> {
  constructor(options?: { initialCapacity?: number; maxCapacity?: number; overflow?: OverflowMode });
  readonly size: number; readonly capacity: number; readonly isEmpty: boolean;
  push(value: T): number; pushFront(value: T): number; shift(): T | undefined; pop(): T | undefined;
  peek(): T | undefined; peekBack(): T | undefined; clear(): void; toArray(): T[]; [Symbol.iterator](): Iterator<T>;
}
export interface CacheStats { hits: number; misses: number; evictions: number; expirations: number; size: number }
export type CacheEvictReason = 'evict' | 'expire' | 'delete' | 'clear';
export class LruTtlCache<K = unknown, V = unknown> {
  constructor(options?: { maxSize?: number; ttlMs?: number; now?: () => number; onEvict?: ((key: K, value: V, reason: CacheEvictReason) => void) | null });
  readonly size: number; get(key: K): V | undefined; set(key: K, value: V, ttlMs?: number): this;
  has(key: K): boolean; delete(key: K): boolean; clear(): void; prune(): number; stats(): CacheStats;
}
export class BinaryHeap<T> {
  constructor(compare?: (a: T, b: T) => number); readonly size: number; readonly isEmpty: boolean;
  push(value: T): number; pop(): T | undefined; peek(): T | undefined; clear(): void; toArray(): T[];
  static from<T>(iterable: Iterable<T>, compare?: (a: T, b: T) => number): BinaryHeap<T>;
}
export class BitSet {
  constructor(bitCapacity?: number); readonly capacity: number; set(i: number): this; clear(i: number): this; has(i: number): boolean; toggle(i: number): this; count(): number; firstSetBit(): number; reset(): this; clone(): BitSet; orInPlace(other: BitSet): this; andInPlace(other: BitSet): this; xorInPlace(other: BitSet): this;
}
export class ObjectPool<T> {
  constructor(factory: () => T, options?: { reset?: (obj: T) => void; initialSize?: number; maxSize?: number }); readonly size: number; acquire(): T; release(obj: T): void; clear(): void; stats(): { pooled: number; maxSize: number; created: number; reused: number; dropped: number };
}
