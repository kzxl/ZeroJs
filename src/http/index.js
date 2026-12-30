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
