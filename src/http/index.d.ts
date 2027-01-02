export class HttpError extends Error { constructor(code: string, message: string, status?: number, detail?: unknown); code: string; status: number; detail: unknown; }
export function parseCookies(header: string | null | undefined): Map<string, string>;
export interface CookieOptions { path?: string | null; domain?: string; maxAge?: number; httpOnly?: boolean; secure?: boolean; sameSite?: string; expires?: string; }
export function serializeCookie(name: string, value: string, options?: CookieOptions): string;
export interface JsonResponseOptions { status?: number; headers?: HeadersInit | null; cacheControl?: string; }
export function jsonResponse(payload: unknown, options?: JsonResponseOptions): Response;
export function errorResponse(code: string, message: string, status?: number, detail?: unknown): Response;
export interface ReadJsonBodyOptions { maxBytes?: number; requireObject?: boolean; allowEmpty?: boolean; }
export function readJsonBody<T = unknown>(request: Request, options?: ReadJsonBodyOptions): Promise<T | Record<string, never>>;
export interface RouteMatch<H = (...args: any[]) => any> { handler: H; params: Record<string, string>; }
export interface Router<H = (...args: any[]) => any> {
  on(method: string, pattern: string, handler: H): this;
  get(pattern: string, handler: H): this;
  post(pattern: string, handler: H): this;
  put(pattern: string, handler: H): this;
  patch(pattern: string, handler: H): this;
  delete(pattern: string, handler: H): this;
  match(method: string, pathname: string): RouteMatch<H> | null;
}
export function createRouter<H = (...args: any[]) => any>(): Router<H>;
export function parseQuery(urlOrSearch: string): Record<string, string | string[]>;
export function withHeaders(response: Response, headers: HeadersInit | Record<string, string | undefined>, options?: { append?: boolean }): Response;
export function withCors(response: Response, options?: { origin?: string; methods?: string; headers?: string; credentials?: boolean; maxAge?: number }): Response;
export function formatSseEvent(event: { event?: string; data: unknown; id?: string; retry?: number }): string;
export type Middleware<Context = unknown> = (ctx: Context, next: () => Promise<Response>) => Response | Promise<Response>;
export function composeMiddleware<Context = unknown>(middlewares: Middleware<Context>[], handler: (ctx: Context) => Response | Promise<Response>): (ctx: Context) => Promise<Response>;
export type HmacSecret = string | Uint8Array | CryptoKey;
export type HmacData = string | Uint8Array | ArrayBuffer | ArrayBufferView;
export function hmacSha256(secret: HmacSecret, data: HmacData): Promise<Uint8Array>;
export function signToken(payload: string, secret: HmacSecret): Promise<string>;
export function verifyToken(token: string, secret: HmacSecret): Promise<string | null>;
export function computeEtag(body: string | Uint8Array, options?: { weak?: boolean }): string;
export interface WithEtagOptions { status?: number; headers?: HeadersInit | null; contentType?: string; cacheControl?: string; weak?: boolean; }
export function withEtag(request: Request, body: unknown, options?: WithEtagOptions): Response;
export interface JsonRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
}
export interface JsonClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  headers?: HeadersInit | null;
  timeoutMs?: number;
  retry?: ({ attempts?: number; baseMs?: number; maxMs?: number; factor?: number; jitter?: number; shouldRetry?: (error: unknown, attempt: number) => boolean; onRetry?: (error: unknown, attempt: number) => void; sleep?: (ms: number, signal?: AbortSignal) => Promise<void> } & Record<string, unknown>) | null;
  breaker?: { execute<T>(fn: () => T | Promise<T>): Promise<T> } | null;
  dedupeGet?: boolean;
}
export interface JsonClient {
  request<T = unknown>(path: string, options?: JsonRequestOptions): Promise<T | null>;
  get<T = unknown>(path: string, options?: JsonRequestOptions): Promise<T | null>;
  post<T = unknown>(path: string, body: unknown, options?: JsonRequestOptions): Promise<T | null>;
  put<T = unknown>(path: string, body: unknown, options?: JsonRequestOptions): Promise<T | null>;
  patch<T = unknown>(path: string, body: unknown, options?: JsonRequestOptions): Promise<T | null>;
  delete<T = unknown>(path: string, options?: JsonRequestOptions): Promise<T | null>;
}
export function createJsonClient(options?: JsonClientOptions): JsonClient;
