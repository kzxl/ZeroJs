// @ts-check
import { toBase64Url, fromBase64Url } from '../bytes/index.js';
import { fnv1a64Hex } from '../hash/index.js';
import { withTimeout, retry } from '../resilience/index.js';
import { SingleFlight } from '../async/index.js';
const utf8 = new TextDecoder();
const encoder = new TextEncoder();

export class HttpError extends Error {
  constructor(code, message, status = 400, detail = null) { super(message); this.name = 'HttpError'; this.code = code; this.status = status; this.detail = detail; }
}

export function parseCookies(header) {
  const cookies = new Map();
  if (!header) return cookies;
  for (const part of header.split(';')) { const i = part.indexOf('='); if (i < 1) continue; const key = part.slice(0, i).trim(); if (key) cookies.set(key, part.slice(i + 1).trim()); }
  return cookies;
}

export function serializeCookie(name, value, { path = '/', domain, maxAge, httpOnly = false, secure = false, sameSite, expires } = {}) {
  const n = String(name), v = String(value);
  if (/[\r\n;]/.test(n) || /[\s=]/.test(n)) throw new RangeError('Invalid cookie name');
  if (/[\r\n;]/.test(v)) throw new RangeError('Invalid cookie value');
  let result = `${n}=${v}`;
  if (path !== undefined && path !== null) result += `; Path=${path}`;
  if (domain !== undefined) result += `; Domain=${domain}`;
  if (maxAge !== undefined) result += `; Max-Age=${maxAge}`;
  if (httpOnly) result += '; HttpOnly'; if (secure) result += '; Secure';
  if (sameSite !== undefined) result += `; SameSite=${sameSite}`;
  if (expires !== undefined) result += `; Expires=${expires}`;
  return result;
}

export function jsonResponse(payload, { status = 200, headers = null, cacheControl = 'no-store' } = {}) {
  const resultHeaders = new Headers(headers ?? undefined);
  resultHeaders.set('Content-Type', 'application/json; charset=utf-8'); resultHeaders.set('Cache-Control', cacheControl);
  return new Response(JSON.stringify(payload), { status, headers: resultHeaders });
}
export function errorResponse(code, message, status = 400, detail = undefined) { return jsonResponse({ ok: false, code, message, ...(detail !== undefined ? { detail } : {}) }, { status }); }

export async function readJsonBody(request, { maxBytes = 1_048_576, requireObject = false, allowEmpty = true } = {}) {
  const contentLength = request.headers.get('Content-Length');
  if (contentLength !== null && /^\d+$/.test(contentLength) && Number(contentLength) > maxBytes) throw new HttpError('http.payload_too_large', 'Request body exceeds maximum size', 413);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > maxBytes) throw new HttpError('http.payload_too_large', 'Request body exceeds maximum size', 413);
  const text = utf8.decode(bytes).trim();
  if (!text) { if (allowEmpty) return {}; throw new HttpError('http.empty_body', 'Request body is empty', 400); }
  let parsed; try { parsed = JSON.parse(text); } catch { throw new HttpError('http.bad_json', 'Invalid JSON body', 400); }
  if (requireObject && (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))) throw new HttpError('http.bad_json', 'JSON body must be an object', 400);
  return parsed;
}

export function createRouter() {
  const exact = new Map(), roots = new Map();
  const router = { on(method, pattern, handler) { const m=String(method).toUpperCase(); if (!pattern.includes(':') && !pattern.includes('*')) { let map=exact.get(m); if(!map) exact.set(m,map=new Map()); map.set(pattern,handler); return router; } let root=roots.get(m); if(!root) roots.set(m,root={children:new Map(),param:null,wild:null,handler:null}); const parts=pattern.split('/'); let node=root; for(let i=0;i<parts.length;i++){const p=parts[i]; if(p.startsWith(':')){if(i===parts.length-1 && p.length>1){node.param??={name:p.slice(1),children:new Map(),param:null,wild:null,handler:null};node=node.param;}else {node.param??={name:p.slice(1),children:new Map(),param:null,wild:null,handler:null};node=node.param;}} else if(p.startsWith('*')){if(i!==parts.length-1||p.length===1) throw new RangeError('Wildcard must be a named trailing segment');node.wild??={name:p.slice(1),children:new Map(),param:null,wild:null,handler:null};node=node.wild;break;} else {let child=node.children.get(p);if(!child)node.children.set(p,child={children:new Map(),param:null,wild:null,handler:null});node=child;} } node.handler=handler; return router; },
    get(p,h) { return router.on('GET',p,h); }, post(p,h) { return router.on('POST',p,h); }, put(p,h) { return router.on('PUT',p,h); }, patch(p,h) { return router.on('PATCH',p,h); }, delete(p,h) { return router.on('DELETE',p,h); },
    match(method, pathname) {
      const actualMethod = String(method).toUpperCase();
      for (const m of [actualMethod, '*']) {
        const h = exact.get(m)?.get(pathname);
        if (h) return { handler: h, params: {} };
      }
      const len = pathname.length;
      for (const m of [actualMethod, '*']) {
        let node = roots.get(m);
        if (!node) continue;
        const params = {};
        let pos = 0;
        let ok = true;
        while (true) {
          const nextSlash = pathname.indexOf('/', pos);
          const segEnd = nextSlash === -1 ? len : nextSlash;
          const seg = pathname.slice(pos, segEnd);
          const child = node.children.get(seg);
          if (child) {
            node = child;
          } else if (node.param) {
            try {
              params[node.param.name] = seg.indexOf('%') === -1 ? seg : decodeURIComponent(seg);
            } catch {
              throw new HttpError('http.bad_path', 'Malformed URL encoding', 400);
            }
            node = node.param;
          } else if (node.wild) {
            const tail = pathname.slice(pos);
            try {
              params[node.wild.name] = tail.indexOf('%') === -1 ? tail : tail.split('/').map(decodeURIComponent).join('/');
            } catch {
              throw new HttpError('http.bad_path', 'Malformed URL encoding', 400);
            }
            node = node.wild;
            break;
          } else {
            ok = false;
            break;
          }
          if (nextSlash === -1) break;
          pos = nextSlash + 1;
        }
        if (ok && node.handler) return { handler: node.handler, params };
        if (ok && node.wild?.handler) return { handler: node.wild.handler, params: { ...params, [node.wild.name]: '' } };
      }
      return null;
    } };
  return router;
}

export function parseQuery(urlOrSearch) { const q=String(urlOrSearch).includes('?')?String(urlOrSearch).slice(String(urlOrSearch).indexOf('?')+1):String(urlOrSearch).replace(/^\?/,'');const out={};for(const [k,v] of new URLSearchParams(q)){if(Object.hasOwn(out,k))out[k]=Array.isArray(out[k])?[...out[k],v]:[out[k],v];else out[k]=v;}return out; }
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
export function withCors(response, options={}) { const {origin='*',methods='GET,POST,PUT,PATCH,DELETE,OPTIONS',headers='Content-Type,Authorization',credentials=false,maxAge=86400}=options;const h=new Headers(response.headers);h.set('Access-Control-Allow-Origin',origin);h.set('Access-Control-Allow-Methods',methods);h.set('Access-Control-Allow-Headers',headers);h.set('Access-Control-Max-Age',String(maxAge));if(credentials)h.set('Access-Control-Allow-Credentials','true');return new Response(response.body,{status:response.status,statusText:response.statusText,headers:h}); }
export function formatSseEvent({event,data,id,retry}) { for(const s of [event,id])if(s!==undefined&&/[\r\n]/.test(s))throw new RangeError('SSE event and id cannot contain line breaks');if(retry!==undefined&&(!Number.isInteger(retry)||retry<0))throw new RangeError('retry must be a non-negative integer');let out='';if(event!==undefined)out+=`event: ${event}\n`;if(id!==undefined)out+=`id: ${id}\n`;if(retry!==undefined)out+=`retry: ${retry}\n`;const value=typeof data==='string'?data:JSON.stringify(data);for(const line of (value??'').split(/\r?\n/))out+=`data: ${line}\n`;return out+'\n'; }
export function composeMiddleware(middlewares,handler) { return async ctx=>{let index=-1;const dispatch=async i=>{if(i<=index)throw new Error('next() called multiple times');index=i;if(i===middlewares.length)return handler(ctx);let called=false;return middlewares[i](ctx,()=>{if(called)throw new Error('next() called multiple times');called=true;return dispatch(i+1);});};return dispatch(0);}; }

/** @param {string | Uint8Array | CryptoKey} secret @param {string | Uint8Array | ArrayBuffer | ArrayBufferView} data @returns {Promise<Uint8Array>} */
export async function hmacSha256(secret, data) {
  const key = typeof secret === 'string' || secret instanceof Uint8Array
    ? await globalThis.crypto.subtle.importKey('raw', typeof secret === 'string' ? encoder.encode(secret) : secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    : secret;
  const bytes = typeof data === 'string' ? encoder.encode(data)
    : data instanceof Uint8Array ? data
      : data instanceof ArrayBuffer ? new Uint8Array(data)
        : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  return new Uint8Array(await globalThis.crypto.subtle.sign('HMAC', key, bytes));
}

/** @param {string} payload @param {string | Uint8Array | CryptoKey} secret @returns {Promise<string>} */
export async function signToken(payload, secret) {
  const bytes = encoder.encode(payload);
  return `${toBase64Url(bytes)}.${toBase64Url(await hmacSha256(secret, bytes))}`;
}

/** @param {string} token @param {string | Uint8Array | CryptoKey} secret @returns {Promise<string | null>} */
export async function verifyToken(token, secret) {
  try {
    if (typeof token !== 'string') return null;
    const separator = token.indexOf('.');
    if (separator < 0 || separator !== token.lastIndexOf('.')) return null;
    const sigPart = token.slice(separator + 1);
    if (sigPart.length !== 43) return null;
    const payloadBytes = fromBase64Url(token.slice(0, separator));
    const signature = fromBase64Url(sigPart);
    if (signature.length !== 32) return null;
    const expected = await hmacSha256(secret, payloadBytes);
    if (expected.length !== 32) return null;
    let diff = 0;
    for (let i = 0; i < 32; i += 1) diff |= signature[i] ^ expected[i];
    if (diff !== 0) return null;
    return new TextDecoder('utf-8', { fatal: true }).decode(payloadBytes);
  } catch { return null; }
}

/** @param {string | Uint8Array} body @param {{ weak?: boolean }} [options] @returns {string} */
export function computeEtag(body, { weak = true } = {}) {
  const tag = `"${fnv1a64Hex(body)}"`;
  return weak ? `W/${tag}` : tag;
}

/** @param {Request} request @param {unknown} body @param {{ status?: number; headers?: HeadersInit | null; contentType?: string; cacheControl?: string; weak?: boolean }} [options] @returns {Response} */
export function withEtag(request, body, { status = 200, headers = null, contentType = 'application/json; charset=utf-8', cacheControl = 'public, max-age=0, must-revalidate', weak = true } = {}) {
  const isBinary = body instanceof Uint8Array || body instanceof ArrayBuffer || ArrayBuffer.isView(body);
  const rawPayload = typeof body === 'string' || isBinary ? body : JSON.stringify(body);
  const payload = rawPayload instanceof ArrayBuffer ? new Uint8Array(rawPayload)
    : ArrayBuffer.isView(rawPayload) && !(rawPayload instanceof Uint8Array) ? new Uint8Array(rawPayload.buffer, rawPayload.byteOffset, rawPayload.byteLength) : rawPayload;
  const etag = computeEtag(/** @type {string | Uint8Array} */ (payload), { weak });
  const responseHeaders = new Headers(headers ?? undefined);
  responseHeaders.set('ETag', etag);
  responseHeaders.set('Cache-Control', cacheControl);
  const requested = request.headers.get('If-None-Match');
  const matches = requested !== null && requested.split(',').some((candidate) => {
    const value = candidate.trim();
    return value === '*' || value.replace(/^W\//i, '') === etag.replace(/^W\//i, '');
  });
  if (matches && status === 200) return new Response(null, { status: 304, headers: responseHeaders });
  responseHeaders.set('Content-Type', contentType);
  return new Response(/** @type {BodyInit} */ (payload), { status, headers: responseHeaders });
}

/** @param {string} baseUrl @param {string} path */
function joinUrl(baseUrl, path) {
  if (!baseUrl) return path;
  return `${baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

/** @param {{ baseUrl?: string; fetchImpl?: typeof fetch; headers?: HeadersInit | null; timeoutMs?: number; retry?: object | null; breaker?: { execute<T>(fn: () => T | Promise<T>): Promise<T> } | null; dedupeGet?: boolean }} [options] */
export function createJsonClient({ baseUrl = '', fetchImpl = globalThis.fetch, headers = null, timeoutMs = 15000, retry: retryOpts = null, breaker = null, dedupeGet = false } = {}) {
  if (typeof fetchImpl !== 'function') throw new TypeError('fetchImpl must be a function');
  const flights = new SingleFlight();
  const defaultHeaders = new Headers(headers ?? undefined);
  async function request(path, options = {}) {
    const url = joinUrl(baseUrl, path);
    const method = String(options.method ?? 'GET').toUpperCase();
    const requestHeaders = new Headers(defaultHeaders);
    new Headers(options.headers ?? undefined).forEach((value, key) => requestHeaders.set(key, value));
    let body = options.body;
    const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
    const isBinary = body instanceof ArrayBuffer || ArrayBuffer.isView(body) || (typeof Blob !== 'undefined' && body instanceof Blob);
    if (body !== undefined && body !== null && typeof body !== 'string' && !isForm && !isBinary) {
      body = JSON.stringify(body);
      if (!requestHeaders.has('Content-Type')) requestHeaders.set('Content-Type', 'application/json');
    }
    const { signal, ...init } = options;
    const run = async () => {
      const fetchAndRead = async (timeoutSignal) => {
        const response = await fetchImpl(url, { ...init, method, headers: requestHeaders, ...(body !== undefined ? { body } : {}), signal: timeoutSignal });
        const raw = response.status === 204 ? '' : await response.text();
        return { response, raw };
      };
      const call = () => withTimeout(fetchAndRead, timeoutMs, { signal });
      const operation = retryOpts ? () => retry(async () => {
        const result = await call();
        if (result.response.status >= 500) {
          let errorBody = null;
          try { errorBody = result.raw ? JSON.parse(result.raw) : null; } catch { errorBody = result.raw || null; }
          const fields = errorBody && typeof errorBody === 'object' ? errorBody : {};
          throw new HttpError(typeof fields.code === 'string' ? fields.code : `http.${result.response.status}`, typeof fields.message === 'string' ? fields.message : result.response.statusText || 'HTTP request failed', result.response.status, fields.detail ?? errorBody);
        }
        return result;
      }, { ...retryOpts, shouldRetry: retryOpts.shouldRetry ?? ((error) => !(error instanceof HttpError) || error.status >= 500), signal }) : call;
      const { response, raw } = await (breaker ? breaker.execute(operation) : operation());
      let value = null;
      if (raw) {
        try { value = JSON.parse(raw); }
        catch (error) {
          if (!response.ok) throw new HttpError(`http.${response.status}`, response.statusText || 'HTTP request failed', response.status, raw);
          throw error;
        }
      }
      if (!response.ok) {
        const error = value && typeof value === 'object' ? value : {};
        throw new HttpError(typeof error.code === 'string' ? error.code : `http.${response.status}`, typeof error.message === 'string' ? error.message : response.statusText || 'HTTP request failed', response.status, error.detail ?? value);
      }
      return value;
    };
    if (dedupeGet && method === 'GET') {
      const sortedHeaders = [...requestHeaders.entries()].sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
      const dedupeKey = JSON.stringify([method, url, sortedHeaders]);
      return flights.do(dedupeKey, run);
    }
    return run();
  }
  return {
    request,
    get: (path, options) => request(path, { ...options, method: 'GET' }),
    post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
    put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
    patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
    delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
  };
}
