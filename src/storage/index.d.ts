import { KeyedMutex } from '../async/index.js';

export interface StorageBackend {
  readonly mode: string;
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface MemoryStorageBackend extends StorageBackend {
  clear(): void;
}

export interface WebStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface KvLike {
  get(key: string, type?: string): Promise<any>;
  put(key: string, value: string): Promise<any>;
  delete(key: string): Promise<any>;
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
}

export interface DocumentStore<Doc = any, Meta = Record<string, any>> {
  readonly mode: string;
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

export function createMemoryBackend(): MemoryStorageBackend;
export function createWebStorageBackend(
  storage: WebStorageLike | null | undefined,
  options?: { quotaMessage?: string },
): StorageBackend;
export function createKvBackend(kv: KvLike): StorageBackend;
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
