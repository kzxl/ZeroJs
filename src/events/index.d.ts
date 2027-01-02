export interface EventBus<Events extends Record<PropertyKey, unknown> = Record<string, unknown>> {
  on<K extends keyof Events>(event: K, handler: (payload: Events[K]) => void): () => void;
  once<K extends keyof Events>(event: K, handler: (payload: Events[K]) => void): () => void;
  off<K extends keyof Events>(event: K, handler: (payload: Events[K]) => void): void;
  emit<K extends keyof Events>(event: K, ...args: undefined extends Events[K] ? [payload?: Events[K]] : [payload: Events[K]]): number;
  clear(event?: keyof Events): void;
  listenerCount(event: keyof Events): number;
}
export function createEventBus<Events extends Record<PropertyKey, unknown> = Record<string, unknown>>(): EventBus<Events>;
export interface Store<T> {
  get(): T;
  set(nextOrUpdater: T | ((state: T) => T)): T;
  subscribe(listener: (next: T, previous: T) => void): () => void;
  select<S>(selector: (state: T) => S, listener: (next: S, previous: S) => void, eq?: (left: S, right: S) => boolean): () => void;
}
export function createStore<T>(initialState: T): Store<T>;
