export interface HlcTimestamp {
  ts: number;
  count: number;
  node: string;
}
export function compareHlc(a: HlcTimestamp, b: HlcTimestamp): number;
export interface HlcClock {
  tick(): HlcTimestamp;
  receive(remote: HlcTimestamp): HlcTimestamp;
  current(): HlcTimestamp;
  pack(hlc?: HlcTimestamp): string;
  unpack(packed: string): HlcTimestamp;
}
export function createHlc(options: { nodeId: string; now?: () => number; maxDriftMs?: number }): HlcClock;

export interface LwwMapEntry<V = unknown> {
  key: string;
  value: V | undefined;
  deleted: boolean;
  hlc: HlcTimestamp;
}
export interface LwwMap<V = unknown> {
  set(key: string, value: V): HlcTimestamp;
  delete(key: string): HlcTimestamp;
  get(key: string): V | undefined;
  has(key: string): boolean;
  entries(): Array<[string, V]>;
  toObject(): Record<string, V>;
  snapshot(): LwwMapEntry<V>[];
  merge(snap: LwwMapEntry<V>[]): number;
}
export function createLwwMap<V = unknown>(options: { nodeId: string; clock?: HlcClock }): LwwMap<V>;

export interface PnCounterSnapshot {
  inc: Record<string, number>;
  dec: Record<string, number>;
}
export interface PnCounter {
  inc(by?: number): void;
  dec(by?: number): void;
  value(): number;
  snapshot(): PnCounterSnapshot;
  merge(snap: Partial<PnCounterSnapshot>): void;
}
export function createPnCounter(options: { nodeId: string }): PnCounter;

export interface OrSetSnapshot<T = string | number> {
  adds: Array<[string, T]>;
  removes: string[];
}
export interface OrSet<T extends string | number = string | number> {
  add(value: T): string;
  remove(value: T): boolean;
  has(value: T): boolean;
  values(): T[];
  snapshot(): OrSetSnapshot<T>;
  merge(snap: Partial<OrSetSnapshot<T>>): void;
}
export function createOrSet<T extends string | number = string | number>(options: { nodeId: string }): OrSet<T>;

export interface UndoStack<T = unknown> {
  current(): T;
  push(nextState: T): boolean;
  undo(): T;
  redo(): T;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  clear(nextState?: T): void;
  stats(): { undoCount: number; redoCount: number };
}
export function createUndoStack<T = unknown>(
  initialState: T,
  options?: { maxHistory?: number; coalesceMs?: number; now?: () => number },
): UndoStack<T>;
