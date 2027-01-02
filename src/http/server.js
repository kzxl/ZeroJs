// @ts-check
import { fnv1a64Hex } from '../hash/index.js';

const utf8 = new TextDecoder();

export class HttpError extends Error {
  /** @param {string} code @param {string} message @param {number} [status] @param {unknown} [detail] */
  constructor(code, message, status = 400, detail = null) {
    super(message);
    this.name = 'HttpError';
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

/** @param {string | null | undefined} header @returns {Map<string, string>} */
export function parseCookies(header) {
  /** @type {Map<string, string>} */
  const cookies = new Map();
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    const key = part.slice(0, i).trim();
    if (key) cookies.set(key, part.slice(i + 1).trim());
  }
  return cookies;
}

/** @param {string} value @param {string} label */
function assertCookieAttr(value, label) {
  if (/[\r\n;]/.test(value)) throw new RangeError(`Invalid cookie ${label}`);
  return value;
}

/** @param {string} name @param {string} value @param {{ path?: string | null, domain?: string, maxAge?: number, httpOnly?: boolean, secure?: boolean, sameSite?: string, expires?: string }} [options] */
export function serializeCookie(name, value, { path = '/', domain, maxAge, httpOnly = false, secure = false, sameSite, expires } = {}) {
  const n = String(name), v = String(value);
  if (/[\r\n;\s=]/.test(n)) throw new RangeError('Invalid cookie name');
  if (/[\r\n;]/.test(v)) throw new RangeError('Invalid cookie value');
  let result = `${n}=${v}`;
  if (path !== undefined && path !== null) result += `; Path=${assertCookieAttr(String(path), 'path')}`;
  if (domain !== undefined) result += `; Domain=${assertCookieAttr(String(domain), 'domain')}`;
  if (maxAge !== undefined) {
    if (typeof maxAge !== 'number' || !Number.isFinite(maxAge)) throw new RangeError('Invalid cookie maxAge');
    result += `; Max-Age=${Math.trunc(maxAge)}`;
  }
  if (httpOnly) result += '; HttpOnly';
  if (secure) result += '; Secure';
  if (sameSite !== undefined) result += `; SameSite=${assertCookieAttr(String(sameSite), 'sameSite')}`;
  if (expires !== undefined) result += `; Expires=${assertCookieAttr(String(expires), 'expires')}`;
  return result;
}

/** @param {unknown} payload @param {{ status?: number, headers?: HeadersInit | null, cacheControl?: string }} [options] */
export function jsonResponse(payload, { status = 200, headers = null, cacheControl = 'no-store' } = {}) {
  const resultHeaders = new Headers(headers ?? undefined);
  resultHeaders.set('Content-Type', 'application/json; charset=utf-8');
  resultHeaders.set('Cache-Control', cacheControl);
  return new Response(JSON.stringify(payload), { status, headers: resultHeaders });
}

/** @param {string} code @param {string} message @param {number} [status] @param {unknown} [detail] */
export function errorResponse(code, message, status = 400, detail = undefined) {
  return jsonResponse({ ok: false, code, message, ...(detail !== undefined ? { detail } : {}) }, { status });
}

/**
 * Reads a request body as JSON while enforcing `maxBytes` incrementally when a stream is available.
 * @param {Request} request
 * @param {{ maxBytes?: number, requireObject?: boolean, allowEmpty?: boolean }} [options]
 */
export async function readJsonBody(request, { maxBytes = 1_048_576, requireObject = false, allowEmpty = true } = {}) {
  const contentLength = request.headers.get('Content-Length');
  if (contentLength !== null && /^\d+$/.test(contentLength) && Number(contentLength) > maxBytes) {
    throw new HttpError('http.payload_too_large', 'Request body exceeds maximum size', 413);
  }
  /** @type {Uint8Array} */
  let bytes;
  if (request.body && typeof request.body.getReader === 'function') {
    const reader = request.body.getReader();
    /** @type {Uint8Array[]} */
    const chunks = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new HttpError('http.payload_too_large', 'Request body exceeds maximum size', 413);
        }
        chunks.push(value);
      }
    } finally {
      try { reader.releaseLock(); } catch { /* ignore */ }
    }
    if (chunks.length === 1) {
      bytes = chunks[0];
    } else {
      bytes = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    }
  } else {
    const buf = await request.arrayBuffer();
    if (buf.byteLength > maxBytes) {
      throw new HttpError('http.payload_too_large', 'Request body exceeds maximum size', 413);
    }
    bytes = new Uint8Array(buf);
  }
  const text = utf8.decode(bytes).trim();
  if (!text) {
    if (allowEmpty) return {};
    throw new HttpError('http.empty_body', 'Request body is empty', 400);
  }
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new HttpError('http.bad_json', 'Invalid JSON body', 400); }
  if (requireObject && (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))) {
    throw new HttpError('http.bad_json', 'JSON body must be an object', 400);
  }
  return parsed;
}

/** @typedef {{ children: Map<string, RouteNode>, params: Array<{ name: string, node: RouteNode }>, wild: { name: string, node: RouteNode } | null, handler: Function | null }} RouteNode */

/** @returns {RouteNode} */
function createRouteNode() {
  return { children: new Map(), params: [], wild: null, handler: null };
}

/** @param {string} segment */
function decodeSegment(segment) {
  try {
    return segment.indexOf('%') === -1 ? segment : decodeURIComponent(segment);
  } catch {
    throw new HttpError('http.bad_path', 'Malformed URL encoding', 400);
  }
}

/** @param {string} tail */
function decodeWildcard(tail) {
  try {
    return tail.indexOf('%') === -1 ? tail : tail.split('/').map(decodeURIComponent).join('/');
  } catch {
    throw new HttpError('http.bad_path', 'Malformed URL encoding', 400);
  }
}

export function createRouter() {
  /** @type {Map<string, Map<string, Function>>} */
  const exact = new Map();
  /** @type {Map<string, RouteNode>} */
  const roots = new Map();

  const router = {
    /** @param {string} method @param {string} pattern @param {Function} handler */
    on(method, pattern, handler) {
      const m = String(method).toUpperCase();
      if (!pattern.includes(':') && !pattern.includes('*')) {
        let map = exact.get(m);
        if (!map) exact.set(m, map = new Map());
        map.set(pattern, handler);
        return router;
      }
      let root = roots.get(m);
      if (!root) roots.set(m, root = createRouteNode());
      const parts = pattern.split('/');
      let node = root;
      for (let i = 0; i < parts.length; i += 1) {
        const p = parts[i];
        if (p.startsWith(':')) {
          if (p.length === 1) throw new RangeError('Parameter segment must be named');
          const name = p.slice(1);
          let entry = node.params.find((item) => item.name === name);
          if (!entry) {
            entry = { name, node: createRouteNode() };
            node.params.push(entry);
          }
          node = entry.node;
        } else if (p.startsWith('*')) {
          if (i !== parts.length - 1 || p.length === 1) {
            throw new RangeError('Wildcard must be a named trailing segment');
          }
          const name = p.slice(1);
          if (!node.wild || node.wild.name !== name) {
            node.wild = { name, node: createRouteNode() };
          }
          node = node.wild.node;
          break;
        } else {
          let child = node.children.get(p);
          if (!child) node.children.set(p, child = createRouteNode());
          node = child;
        }
      }
      node.handler = handler;
      return router;
    },
    /** @param {string} p @param {Function} h */
    get(p, h) { return router.on('GET', p, h); },
    /** @param {string} p @param {Function} h */
    post(p, h) { return router.on('POST', p, h); },
    /** @param {string} p @param {Function} h */
    put(p, h) { return router.on('PUT', p, h); },
    /** @param {string} p @param {Function} h */
    patch(p, h) { return router.on('PATCH', p, h); },
    /** @param {string} p @param {Function} h */
    delete(p, h) { return router.on('DELETE', p, h); },
    /** @param {string} method @param {string} pathname */
    match(method, pathname) {
      const actualMethod = String(method).toUpperCase();
      for (const m of [actualMethod, '*']) {
        const h = exact.get(m)?.get(pathname);
        if (h) return { handler: h, params: {} };
      }
      const len = pathname.length;
      /**
       * Backtracking DFS over static -> named params -> wildcard.
       * @param {RouteNode} node
       * @param {number} pos
       * @param {Record<string, string>} params
       * @returns {{ handler: Function, params: Record<string, string> } | null}
       */
      const walk = (node, pos, params) => {
        const nextSlash = pathname.indexOf('/', pos);
        const segEnd = nextSlash === -1 ? len : nextSlash;
        const seg = pathname.slice(pos, segEnd);
        const isLast = nextSlash === -1;

        const child = node.children.get(seg);
        if (child) {
          if (isLast) {
            if (child.handler) return { handler: child.handler, params };
            if (child.wild?.node.handler) {
              return { handler: child.wild.node.handler, params: { ...params, [child.wild.name]: '' } };
            }
          } else {
            const found = walk(child, nextSlash + 1, params);
            if (found) return found;
          }
        }

        if (node.params.length > 0) {
          const decoded = decodeSegment(seg);
          for (let i = 0; i < node.params.length; i += 1) {
            const entry = node.params[i];
            const prevHad = Object.hasOwn(params, entry.name);
            const prevVal = params[entry.name];
            params[entry.name] = decoded;
            if (isLast) {
              if (entry.node.handler) return { handler: entry.node.handler, params };
              if (entry.node.wild?.node.handler) {
                return { handler: entry.node.wild.node.handler, params: { ...params, [entry.node.wild.name]: '' } };
              }
            } else {
              const found = walk(entry.node, nextSlash + 1, params);
              if (found) return found;
            }
            if (prevHad) params[entry.name] = prevVal;
            else delete params[entry.name];
          }
        }

        if (node.wild && node.wild.node.handler) {
          params[node.wild.name] = decodeWildcard(pathname.slice(pos));
          return { handler: node.wild.node.handler, params };
        }
        return null;
      };

      for (const m of [actualMethod, '*']) {
        const root = roots.get(m);
        if (!root) continue;
        const found = walk(root, 0, {});
        if (found) return found;
      }
      return null;
    },
  };
  return router;
}

/** @param {string} urlOrSearch @returns {Record<string, string | string[]>} */
export function parseQuery(urlOrSearch) {
  let raw = String(urlOrSearch);
  const hashIdx = raw.indexOf('#');
  if (hashIdx >= 0) raw = raw.slice(0, hashIdx);
  const qIdx = raw.indexOf('?');
  const q = qIdx >= 0 ? raw.slice(qIdx + 1) : raw;
  /** @type {Record<string, string | string[]>} */
  const out = {};
  for (const [k, v] of new URLSearchParams(q)) {
    if (Object.hasOwn(out, k)) {
      const existing = out[k];
      if (Array.isArray(existing)) existing.push(v);
      else if (k === '__proto__') Object.defineProperty(out, k, { value: [existing, v], enumerable: true, writable: true, configurable: true });
      else out[k] = [existing, v];
    } else if (k === '__proto__') {
      Object.defineProperty(out, k, { value: v, enumerable: true, writable: true, configurable: true });
    } else {
      out[k] = v;
    }
  }
  return out;
}

/** @param {Response} response @param {HeadersInit | Record<string, string | undefined>} headers @param {{ append?: boolean }} [options] */
export function withHeaders(response, headers, { append = false } = {}) {
  const h = new Headers(response.headers);
  if (headers instanceof Headers) {
    headers.forEach((value, key) => {
      if (append) h.append(key, value);
      else h.set(key, value);
    });
  } else if (Array.isArray(headers)) {
    for (const [key, value] of headers) {
      if (append) h.append(key, String(value));
      else h.set(key, String(value));
    }
  } else if (headers && typeof headers === 'object') {
    for (const [key, value] of Object.entries(headers)) {
      if (value === undefined) continue;
      if (append) h.append(key, String(value));
      else h.set(key, String(value));
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: h,
  });
}

/** @param {Response} response @param {{ origin?: string, methods?: string, headers?: string, credentials?: boolean, maxAge?: number }} [options] */
export function withCors(response, options = {}) {
  const { origin = '*', methods = 'GET,POST,PUT,PATCH,DELETE,OPTIONS', headers = 'Content-Type,Authorization', credentials = false, maxAge = 86400 } = options;
  const h = new Headers(response.headers);
  h.set('Access-Control-Allow-Origin', origin);
  h.set('Access-Control-Allow-Methods', methods);
  h.set('Access-Control-Allow-Headers', headers);
  h.set('Access-Control-Max-Age', String(maxAge));
  if (credentials) h.set('Access-Control-Allow-Credentials', 'true');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers: h });
}

/** @param {{ event?: string, data: unknown, id?: string, retry?: number }} param0 */
export function formatSseEvent({ event, data, id, retry }) {
  for (const s of [event, id]) if (s !== undefined && /[\r\n]/.test(s)) throw new RangeError('SSE event and id cannot contain line breaks');
  if (retry !== undefined && (!Number.isInteger(retry) || retry < 0)) throw new RangeError('retry must be a non-negative integer');
  let out = '';
  if (event !== undefined) out += `event: ${event}\n`;
  if (id !== undefined) out += `id: ${id}\n`;
  if (retry !== undefined) out += `retry: ${retry}\n`;
  const value = typeof data === 'string' ? data : JSON.stringify(data);
  for (const line of (value ?? '').split(/\r?\n/)) out += `data: ${line}\n`;
  return out + '\n';
}

/** @param {Function[]} middlewares @param {Function} handler */
export function composeMiddleware(middlewares, handler) {
  return async (/** @type {any} */ ctx) => {
    let index = -1;
    /** @param {number} i @returns {Promise<Response>} */
    const dispatch = async (i) => {
      if (i <= index) throw new Error('next() called multiple times');
      index = i;
      if (i === middlewares.length) return handler(ctx);
      let called = false;
      return middlewares[i](ctx, () => {
        if (called) throw new Error('next() called multiple times');
        called = true;
        return dispatch(i + 1);
      });
    };
    return dispatch(0);
  };
}

/** @param {string | Uint8Array} body @param {{ weak?: boolean }} [options] @returns {string} */
export function computeEtag(body, { weak = true } = {}) {
  const tag = `"${fnv1a64Hex(body)}"`;
  return weak ? `W/${tag}` : tag;
}

/** @param {Request} request @param {unknown} body @param {{ status?: number, headers?: HeadersInit | null, contentType?: string, cacheControl?: string, weak?: boolean }} [options] @returns {Response} */
export function withEtag(request, body, { status = 200, headers = null, contentType = 'application/json; charset=utf-8', cacheControl = 'public, max-age=0, must-revalidate', weak = true } = {}) {
  const isBinary = body instanceof Uint8Array || body instanceof ArrayBuffer || ArrayBuffer.isView(body);
  const rawPayload = typeof body === 'string' || isBinary ? body : body === undefined ? '' : JSON.stringify(body);
  const payload = rawPayload instanceof ArrayBuffer ? new Uint8Array(rawPayload)
    : ArrayBuffer.isView(rawPayload) && !(rawPayload instanceof Uint8Array) ? new Uint8Array(rawPayload.buffer, rawPayload.byteOffset, rawPayload.byteLength) : rawPayload;
  const etag = computeEtag(/** @type {string | Uint8Array} */ (payload), { weak });
  const responseHeaders = new Headers(headers ?? undefined);
  responseHeaders.set('ETag', etag);
  responseHeaders.set('Cache-Control', cacheControl);
  const method = (request.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD') {
    const requested = request.headers.get('If-None-Match');
    const matches = requested !== null && requested.split(',').some((candidate) => {
      const value = candidate.trim();
      return value === '*' || value.replace(/^W\//i, '') === etag.replace(/^W\//i, '');
    });
    if (matches && status === 200) return new Response(null, { status: 304, headers: responseHeaders });
  }
  responseHeaders.set('Content-Type', contentType);
  return new Response(/** @type {BodyInit} */ (payload), { status, headers: responseHeaders });
}
