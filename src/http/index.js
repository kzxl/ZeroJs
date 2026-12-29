// @ts-check
const utf8 = new TextDecoder();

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
  const routes = [];
  const router = { on(method, pattern, handler) { routes.push({ method: String(method).toUpperCase(), pattern, handler }); return router; },
    get(p,h) { return router.on('GET',p,h); }, post(p,h) { return router.on('POST',p,h); }, put(p,h) { return router.on('PUT',p,h); }, patch(p,h) { return router.on('PATCH',p,h); }, delete(p,h) { return router.on('DELETE',p,h); },
    match(method, pathname) { const actualMethod = String(method).toUpperCase(); const parts = pathname.split('/'); for (const route of routes) { if (route.method !== actualMethod && route.method !== '*') continue; const patternParts = route.pattern.split('/'); if (patternParts.length !== parts.length) continue; const params = {}; let matched = true; for (let i = 0; i < parts.length; i++) { const token = patternParts[i]; if (token.startsWith(':')) { try { params[token.slice(1)] = decodeURIComponent(parts[i]); } catch { throw new HttpError('http.bad_path', 'Malformed URL encoding', 400); } } else if (token !== parts[i]) { matched = false; break; } } if (matched) return { handler: route.handler, params }; } return null; } };
  return router;
}
