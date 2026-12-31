export interface ZeroErrorOptions {
  status?: number;
  cause?: unknown;
  meta?: unknown;
  detail?: unknown;
}
export class ZeroError extends Error {
  /**
   * @param detailOrOptions Legacy positional detail, or a plain `{ status, cause, meta, detail }` options object.
   */
  constructor(code: string, message: string, detailOrOptions?: ZeroErrorOptions | unknown);
  code: string;
  detail: unknown;
  meta: unknown;
  status?: number;
}
export type OkResult<T> = { ok: true; value: T; error: null };
export type ErrResult = { ok: false; value: null; error: ZeroError };
export function ok<T>(value: T): OkResult<T>;
export function err(code: string, message: string, detailOrOptions?: ZeroErrorOptions | unknown): ErrResult;
export function errFrom(error: unknown, fallbackCode?: string): ErrResult;
export function isOk(result: { ok: boolean }): boolean;
export function isErr(result: { ok: boolean }): boolean;
export function unwrap<T>(result: OkResult<T> | ErrResult): T;
export function unwrapOr<T>(result: OkResult<T> | ErrResult, fallback: T): T;
