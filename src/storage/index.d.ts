import { KeyedMutex } from '../async/index.js';

export interface StorageBackend {
  readonly mode: string;
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface StoragePutOptions<M = any> {
  metadata?: M;
  /** Absolute expiration in epoch seconds. */
  expiration?: number;
  /** Relative expiration in seconds from now. */
  expirationTtl?: number;
}

export interface StorageListKey<M = any> {
  name: string;
  metadata: M | null;
  expiration: number | null;
}

export interface StorageListOptions {
  prefix?: string;
  cursor?: string | null;
  limit?: number;
}

export interface StorageListResult<K = StorageListKey> {
  keys: K[];
  listComplete: boolean;
  cursor: string | null;
}

export interface MetadataStorageBackend<M = any> extends StorageBackend {
  readonly hasMetadata: boolean;
  put(key: string, value: string, options?: StoragePutOptions<M>): Promise<void>;
  getWithMetadata(key: string): Promise<{ value: string | null; metadata: M | null }>;
  list(options?: StorageListOptions): Promise<StorageListResult<any>>;
  listAll(prefix?: string): Promise<StorageListKey<M>[]>;
}

export interface MemoryStorageBackend extends MetadataStorageBackend {
  readonly hasMetadata: true;
  list(options?: StorageListOptions): Promise<StorageListResult<StorageListKey>>;
  clear(): void;
}

export interface MemoryBackendOptions {
  /** Millisecond clock used only for expiration bookkeeping (defaults to Date.now). */
  now?: () => number;
}

export interface KvStorageBackend extends MetadataStorageBackend {
  readonly mode: 'kv';
}

export interface WebStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface KvLike {
  get(key: string, type?: string): Promise<any>;
  put(key: string, value: string, options?: StoragePutOptions): Promise<any>;
  delete(key: string): Promise<any>;
  list?(options?: { prefix?: string; cursor?: string; limit?: number }): Promise<{
    keys: Array<{ name: string; metadata?: any; expiration?: number }>;
    list_complete?: boolean;
    cursor?: string;
  }>;
  getWithMetadata?(key: string, type?: string): Promise<{ value: any; metadata: any } | null>;
}

export interface DocumentIndex<Meta = Record<string, any>> {
  activeId: string | null;
  items: Meta[];
}

export interface DocumentStoreOptions<Meta = Record<string, any>> {
  backend: StorageBackend;
  prefix?: string;
  indexKey?: string | null;
  itemKey?: ((id: string) => string) | null;
  idField?: string;
  timestampField?: string;
  coalesceMs?: number;
  summaryEqual?: ((prev: Meta, next: Meta) => boolean) | null;
  now?: () => number;
  lock?: KeyedMutex | null;
  lockKey?: string;
  /** Store summaries as native key metadata (requires `backend.hasMetadata === true`). */
  useBackendMetadata?: boolean;
  /** Item key prefix; defaults to `${prefix}:item:`. Required with a custom `itemKey` in metadata mode. */
  keyPrefix?: string;
  toMetadata?: ((entry: Meta) => any) | null;
  fromMetadata?: ((id: string, metadata: any) => Meta | null | undefined) | null;
}

export interface DocumentStore<Doc = any, Meta = Record<string, any>> {
  readonly mode: string;
  /** True when metadata mode is active (option enabled and backend supports metadata). */
  readonly usesBackendMetadata: boolean;
  readIndex(): Promise<DocumentIndex<Meta>>;
  list(): Promise<Meta[]>;
  getActiveId(): Promise<string | null>;
  setActiveId(id: string | null): Promise<void>;
  getRaw(id: string): Promise<string | null>;
  get(id: string): Promise<Doc | null>;
  put(id: string, docOrJson: Doc | string, meta?: Meta, options?: { setActive?: boolean }): Promise<Meta>;
  delete(id: string): Promise<void>;
}

export interface SaveEnvelope<State = any, Meta = unknown> {
  format: string;
  version: number;
  exportedAtUtc: string;
  meta?: Meta;
  state: State;
  [key: string]: unknown;
}

export function createMemoryBackend(options?: MemoryBackendOptions): MemoryStorageBackend;
export function createWebStorageBackend(
  storage: WebStorageLike | null | undefined,
  options?: { quotaMessage?: string },
): StorageBackend;
export function createKvBackend(kv: KvLike): KvStorageBackend;

/** Minimal structural subset of IDBFactory used by createIndexedDbBackend (inject the real one). */
export interface IndexedDbFactoryLike {
  open(name: string, version?: number): any;
}

export interface IndexedDbBackendOptions {
  indexedDB?: IndexedDbFactoryLike | null;
  dbName?: string;
  storeName?: string;
  version?: number;
  quotaMessage?: string;
}

export interface IndexedDbStorageBackend extends StorageBackend {
  readonly mode: 'indexeddb';
  /** Opens (or reuses) the database; rejects when the factory is missing, errors, or is blocked. */
  ready(): Promise<void>;
  list(options?: StorageListOptions): Promise<StorageListResult<StorageListKey>>;
  listAll(prefix?: string): Promise<StorageListKey[]>;
  clear(): Promise<void>;
  close(): void;
}

export interface ProbeableStorageBackend extends StorageBackend {
  readonly hasMetadata?: boolean;
  ready?(): Promise<unknown>;
  put(key: string, value: string, options?: StoragePutOptions): Promise<void>;
  getWithMetadata?(key: string): Promise<{ value: string | null; metadata: any | null }>;
  list?(options?: StorageListOptions): Promise<StorageListResult<any>>;
  listAll?(prefix?: string): Promise<StorageListKey[]>;
  close?(): void;
}

export interface FallbackBackendOptions {
  /** Transparently fail over to the next healthy backend on runtime non-quota errors (default: true). */
  failOverOnError?: boolean;
}

export interface FallbackStorageBackend extends StorageBackend {
  /** Mode of the active backend, or `'pending'` before resolution. */
  readonly mode: string;
  readonly hasMetadata: boolean;
  resolve(): Promise<ProbeableStorageBackend>;
  put(key: string, value: string, options?: StoragePutOptions): Promise<void>;
  getWithMetadata(key: string): Promise<{ value: string | null; metadata: any | null }>;
  list(options?: StorageListOptions): Promise<StorageListResult<any>>;
  listAll(prefix?: string): Promise<StorageListKey[]>;
  close(): void;
}

export function createIndexedDbBackend(options?: IndexedDbBackendOptions): IndexedDbStorageBackend;
export function createFallbackBackend(backends: ProbeableStorageBackend[], options?: FallbackBackendOptions): FallbackStorageBackend;
export function migrateBackend(options: {
  from: Pick<StorageBackend, 'get' | 'delete'>;
  to: Pick<StorageBackend, 'get' | 'put'>;
  keys: Iterable<string>;
  markerKey?: string | null;
  deleteSource?: boolean;
}): Promise<{ migrated: number; skipped: boolean }>;
export function createDocumentStore<Doc = any, Meta = Record<string, any>>(
  options: DocumentStoreOptions<Meta>,
): DocumentStore<Doc, Meta>;
export function writeEnvelope<State = any, Meta = unknown>(
  state: State,
  options: {
    format: string;
    version?: number;
    meta?: Meta;
    extra?: Record<string, unknown> | null;
    now?: () => string;
  },
): SaveEnvelope<State, Meta>;
export function readEnvelope<State = any, Meta = any>(
  rawOrObj: string | Record<string, any>,
  options: {
    format: string;
    targetVersion?: number;
    migrations?: Record<number, (state: any) => any> | null;
    allowRaw?: boolean;
  },
): { state: State; meta: Meta | null; version: number; migratedFrom: number };
