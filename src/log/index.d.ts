export type LogLevel = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'silent';
export declare const LOG_LEVELS: Readonly<Record<LogLevel, number>>;
export declare const DEFAULT_REDACT_KEYS: readonly string[];
export declare function redactObject<T>(value: T, keysSet?: Set<string>): T;
export interface MemorySink<T = Record<string, unknown>> { write(record: T): void; entries(): T[]; clear(): void; readonly size: number }
export declare function createMemorySink<T = Record<string, unknown>>(maxEntries?: number): MemorySink<T>;
export interface Logger { trace(msg: string, data?: unknown): void; debug(msg: string, data?: unknown): void; info(msg: string, data?: unknown): void; warn(msg: string, data?: unknown): void; error(msg: string, data?: unknown): void; child(extraFields: Record<string, unknown>): Logger; setLevel(level: LogLevel): void; readonly level: LogLevel }
export declare function createLogger(options?: { level?: LogLevel; name?: string; fields?: Record<string, unknown> | null; sink?: { write(record: Record<string, unknown>): void } | null; now?: () => number; redactKeys?: readonly string[] }): Logger;
