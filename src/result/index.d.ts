export class ZeroError extends Error {
  constructor(code: string, message: string, detail?: unknown);
  code: string;
  detail: unknown;
}
export type OkResult<T> = { ok: true; value: T; error: null };
export type ErrResult = { ok: false; value: null; error: ZeroError };
export function ok<T>(value: T): OkResult<T>;
export function err(code: string, message: string, detail?: unknown): ErrResult;
export function errFrom(error: unknown, fallbackCode?: string): ErrResult;
export function isOk(result: { ok: boolean }): boolean;
export function isErr(result: { ok: boolean }): boolean;
export function unwrap<T>(result: OkResult<T> | ErrResult): T;
export function unwrapOr<T>(result: OkResult<T> | ErrResult, fallback: T): T;
