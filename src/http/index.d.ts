export class HttpError extends Error { constructor(code: string, message: string, status?: number, detail?: unknown); code: string; status: number; detail: unknown; }
export function parseCookies(header: string | null | undefined): Map<string, string>;
export interface CookieOptions { path?: string | null; domain?: string; maxAge?: number; httpOnly?: boolean; secure?: boolean; sameSite?: string; expires?: string; }
export function serializeCookie(name: string, value: string, options?: CookieOptions): string;
export interface JsonResponseOptions { status?: number; headers?: HeadersInit | null; cacheControl?: string; }
export function jsonResponse(payload: unknown, options?: JsonResponseOptions): Response;
export function errorResponse(code: string, message: string, status?: number, detail?: unknown): Response;
export interface ReadJsonBodyOptions { maxBytes?: number; requireObject?: boolean; allowEmpty?: boolean; }
export function readJsonBody<T = unknown>(request: Request, options?: ReadJsonBodyOptions): Promise<T | Record<string, never>>;
export interface RouteMatch { handler: Function; params: Record<string, string>; }
export interface Router { on(method: string, pattern: string, handler: Function): this; get(pattern: string, handler: Function): this; post(pattern: string, handler: Function): this; put(pattern: string, handler: Function): this; patch(pattern: string, handler: Function): this; delete(pattern: string, handler: Function): this; match(method: string, pathname: string): RouteMatch | null; }
export function createRouter(): Router;
export function parseQuery(urlOrSearch: string): Record<string, string | string[]>;
export function withHeaders(response: Response, headers: HeadersInit | Record<string, string | undefined>, options?: { append?: boolean }): Response;
export function withCors(response: Response, options?: { origin?: string; methods?: string; headers?: string; credentials?: boolean; maxAge?: number }): Response;
export function formatSseEvent(event: { event?: string; data: unknown; id?: string; retry?: number }): string;
export type Middleware<Context = unknown> = (ctx: Context, next: () => Promise<Response>) => Promise<Response>;
export function composeMiddleware<Context = unknown>(middlewares: Middleware<Context>[], handler: (ctx: Context) => Response | Promise<Response>): (ctx: Context) => Promise<Response>;
