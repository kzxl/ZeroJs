export interface LazyOptions<T> {
  onLoad?: (value: T) => void;
  onError?: (err: unknown) => void;
  dispose?: (value: T) => void;
}

export interface LazyCell<T> {
  get(): Promise<T>;
  peek(): T | undefined;
  isLoaded(): boolean;
  isPending(): boolean;
  preload(): void;
  reset(): void;
}

export function createLazy<T>(factory: () => T | Promise<T>, options?: LazyOptions<T>): LazyCell<T>;

export interface LazyRegistryOptions<K, V> {
  maxConcurrency?: number;
  maxCached?: number;
  ttlMs?: number;
  now?: () => number;
  onError?: (key: K, err: unknown) => void;
  dispose?: (key: K, value: V) => void;
}

export interface LazyRegistryStats {
  registered: number;
  loaded: number;
  inFlight: number;
  hits: number;
  misses: number;
}

export interface LazyRegistry<K extends string = string, V = unknown> {
  register(key: K, fn: () => V | Promise<V>): this;
  unregister(key: K): boolean;
  has(key: K): boolean;
  isLoaded(key: K): boolean;
  peek(key: K): V | undefined;
  load(key: K): Promise<V>;
  preload(keys: Iterable<K>): void;
  evict(key: K): boolean;
  clear(): void;
  keys(): K[];
  stats(): LazyRegistryStats;
}

export function createLazyRegistry<K extends string = string, V = unknown>(
  loaders?: Partial<Record<K, () => V | Promise<V>>> | Map<K, () => V | Promise<V>>,
  options?: LazyRegistryOptions<K, V>,
): LazyRegistry<K, V>;

export interface IdlePrefetcherOptions {
  concurrency?: number;
  schedule?: (run: () => void) => void;
  onError?: (key: string, err: unknown) => void;
}

export interface IdlePrefetcherStats {
  queued: number;
  running: number;
  completed: number;
  failed: number;
  paused: boolean;
}

export interface IdlePrefetcher {
  enqueue(key: string, task: () => unknown | Promise<unknown>, opts?: { priority?: number }): boolean;
  start(): void;
  pause(): void;
  cancel(key: string): boolean;
  clear(): void;
  flush(): Promise<void>;
  stats(): IdlePrefetcherStats;
}

export function createIdlePrefetcher(options?: IdlePrefetcherOptions): IdlePrefetcher;

export interface ResourceLoaderOptions<K> {
  maxConcurrency?: number;
  maxSize?: number;
  ttlMs?: number;
  now?: () => number;
  onError?: (key: K, err: unknown) => void;
}

export interface ResourceLoaderStats {
  hits: number;
  misses: number;
  evictions: number;
  expirations: number;
  size: number;
  inFlight: number;
}

export interface ResourceLoader<K = string, V = unknown> {
  load(key: K, fetcher: (signal?: AbortSignal) => V | Promise<V>, opts?: { ttlMs?: number; signal?: AbortSignal }): Promise<V>;
  peek(key: K): V | undefined;
  has(key: K): boolean;
  preload(key: K, fetcher: (signal?: AbortSignal) => V | Promise<V>, opts?: { ttlMs?: number }): void;
  invalidate(key: K): boolean;
  clear(): void;
  prune(): number;
  stats(): ResourceLoaderStats;
}

export function createResourceLoader<K = string, V = unknown>(options?: ResourceLoaderOptions<K>): ResourceLoader<K, V>;

export interface VirtualWindowInput {
  total: number;
  itemHeight: number;
  scrollTop: number;
  viewportHeight: number;
  overscan?: number;
}

export interface VirtualWindowRange {
  start: number;
  end: number;
  offsetTop: number;
  totalHeight: number;
  visibleCount: number;
}

export function computeVirtualWindow(params: VirtualWindowInput): VirtualWindowRange;
