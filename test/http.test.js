import test from 'node:test';
import assert from 'node:assert/strict';
import { HttpError, parseCookies, serializeCookie, jsonResponse, errorResponse, readJsonBody, createRouter, parseQuery, withHeaders, withCors, formatSseEvent, composeMiddleware, hmacSha256, signToken, verifyToken, computeEtag, withEtag, createJsonClient } from '../src/http/index.js';
import { toBase64Url } from '../src/bytes/index.js';

test('parseCookies trims and skips malformed entries',()=>{assert.deepEqual([...parseCookies(' a = one ; broken; =empty; b= two=three ')],[['a','one'],['b','two=three']]);assert.equal(parseCookies('').size,0);});
test('serializeCookie formats options and rejects header injection',()=>{assert.equal(serializeCookie('sid','abc',{path:'/x',domain:'example.test',maxAge:60,httpOnly:true,secure:true,sameSite:'Strict',expires:'Wed, 21 Oct 2030 07:28:00 GMT'}),'sid=abc; Path=/x; Domain=example.test; Max-Age=60; HttpOnly; Secure; SameSite=Strict; Expires=Wed, 21 Oct 2030 07:28:00 GMT');for(const [n,v] of [['bad name','x'],['x=y','z'],['x','a;b'],['x','a\r\nb']])assert.throws(()=>serializeCookie(n,v),RangeError);});
test('json and error responses set headers and body',async()=>{const r=jsonResponse({ok:true},{status:201,cacheControl:'max-age=10',headers:{'X-Test':'yes'}});assert.equal(r.status,201);assert.equal(r.headers.get('content-type'),'application/json; charset=utf-8');assert.equal(r.headers.get('cache-control'),'max-age=10');assert.deepEqual(await r.json(),{ok:true});const e=errorResponse('x','bad',422,{field:'name'});assert.equal(e.status,422);assert.deepEqual(await e.json(),{ok:false,code:'x',message:'bad',detail:{field:'name'}});});
test('readJsonBody validates content and byte limits',async()=>{assert.deepEqual(await readJsonBody(new Request('https://x',{method:'POST',body:'{"name":"Việt"}'}),{requireObject:true}),{name:'Việt'});assert.deepEqual(await readJsonBody(new Request('https://x',{method:'POST'})),{});await assert.rejects(readJsonBody(new Request('https://x',{method:'POST'}),{allowEmpty:false}),e=>e instanceof HttpError&&e.code==='http.empty_body');await assert.rejects(readJsonBody(new Request('https://x',{method:'POST',body:'{' })),e=>e.code==='http.bad_json');for(const body of ['null','[]','1'])await assert.rejects(readJsonBody(new Request('https://x',{method:'POST',body}),{requireObject:true}),e=>e.code==='http.bad_json');await assert.rejects(readJsonBody(new Request('https://x',{method:'POST',body:'{"x":"á"}'}),{maxBytes:8}),e=>e.code==='http.payload_too_large'&&e.status===413);await assert.rejects(readJsonBody(new Request('https://x',{method:'POST',headers:{'Content-Length':'12'},body:'{}'}),{maxBytes:4}),e=>e.code==='http.payload_too_large');});
test('router matches exact paths, decoded params, methods and wildcard',()=>{const h=()=>{};const r=createRouter().get('/item/:id',h).on('*','/health',h);assert.deepEqual(r.match('GET','/item/a%20b'),{handler:h,params:{id:'a b'}});assert.equal(r.match('POST','/item/1'),null);assert.deepEqual(r.match('PATCH','/health'),{handler:h,params:{}});assert.equal(r.match('GET','/items/1'),null);assert.throws(()=>r.match('GET','/item/%XX'),e=>e.code==='http.bad_path'&&e.status===400);});
test('query, CORS, SSE and middleware',async()=>{assert.deepEqual(parseQuery('https://x.test/a?a=1&a=2&b=x+y'),{a:['1','2'],b:'x y'});assert.deepEqual(parseQuery('?x=1'),{x:'1'});const c=withCors(new Response('ok',{status:201,headers:{'X-A':'b'}}),{credentials:true});assert.equal(c.status,201);assert.equal(c.headers.get('x-a'),'b');assert.equal(c.headers.get('access-control-allow-credentials'),'true');assert.equal(formatSseEvent({event:'x',data:'a\nb',id:'1',retry:2}),'event: x\nid: 1\nretry: 2\ndata: a\ndata: b\n\n');assert.throws(()=>formatSseEvent({data:'',id:'x\ny'}),RangeError);assert.throws(()=>formatSseEvent({data:'',retry:-1}),RangeError);const run=composeMiddleware([async(_,next)=>{const r=await next();return r;}],()=>new Response('done'));assert.equal(await (await run({})).text(),'done');});
test('withHeaders sets or appends headers without mutating status or body', async () => {
  const base = new Response('hello', { status: 202, headers: { 'X-One': '1', 'Set-Cookie': 'a=1; Path=/' } });
  const appended = withHeaders(base, { 'Set-Cookie': 'b=2; Path=/', 'X-Skip': undefined }, { append: true });
  assert.equal(appended.status, 202);
  assert.equal(appended.headers.get('x-one'), '1');
  assert.equal(appended.headers.get('x-skip'), null);
  assert.equal(await appended.text(), 'hello');
  const setCookies = appended.headers.getSetCookie();
  assert.deepEqual(setCookies, ['a=1; Path=/', 'b=2; Path=/']);

  const replaced = withHeaders(new Response('ok'), [['X-One', 'replaced']]);
  assert.equal(replaced.headers.get('x-one'), 'replaced');
});

test('HMAC tokens support UTF-8, CryptoKey, and reject malformed or modified values', async () => {
  const secret = 'a sufficiently long test secret';
  const payload = 'Tài khoản: Nguyễn Ánh 🌿';
  const signature = await hmacSha256(secret, new DataView(new TextEncoder().encode('data').buffer));
  assert.equal(signature.length, 32);
  const token = await signToken(payload, secret);
  assert.equal(await verifyToken(token, secret), payload);
  assert.equal(await verifyToken(token, 'wrong secret'), null);
  assert.equal(await verifyToken(`${toBase64Url(new TextEncoder().encode('tampered'))}.${token.split('.')[1]}`, secret), null);
  const [encoded, mac] = token.split('.');
  assert.equal(await verifyToken(`${encoded}.${mac.slice(0, -1)}A`, secret), null);
  for (const malformed of ['', 'abc', 'a.b.c', '.sig', 'payload.', '***.%%%']) assert.equal(await verifyToken(malformed, secret), null);
  assert.equal(await verifyToken(/** @type {string} */ (null), secret), null);
  const invalidUtf8 = new Uint8Array([0xff]);
  const invalidUtf8Token = `${toBase64Url(invalidUtf8)}.${toBase64Url(await hmacSha256(secret, invalidUtf8))}`;
  assert.equal(await verifyToken(invalidUtf8Token, secret), null);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  assert.equal(await verifyToken(await signToken(payload, key), key), payload);
});

test('ETags support exact, weak, list, wildcard, and object responses', async () => {
  const body = { ok: true, text: 'đúng' };
  const base = withEtag(new Request('https://x.test/data'), body);
  assert.equal(base.status, 200);
  assert.equal(await base.text(), JSON.stringify(body));
  assert.match(computeEtag('abc'), /^W\/"[0-9a-f]{16}"$/);
  const strong = computeEtag('abc', { weak: false });
  assert.match(strong, /^"[0-9a-f]{16}"$/);
  const etag = base.headers.get('etag');
  for (const match of [etag, etag.replace(/^W\//, ''), `"other", ${etag}`, '*']) {
    const response = withEtag(new Request('https://x.test', { headers: { 'If-None-Match': match } }), body);
    assert.equal(response.status, 304);
    assert.equal(response.headers.get('etag'), computeEtag(JSON.stringify(body)));
    assert.equal(response.headers.get('cache-control'), 'public, max-age=0, must-revalidate');
    assert.equal(await response.text(), '');
  }
  const nonMatch = withEtag(new Request('https://x.test', { headers: { 'If-None-Match': '"nope"' } }), 'abc');
  assert.equal(nonMatch.status, 200);
  assert.equal(await nonMatch.text(), 'abc');
  const explicitStrong = withEtag(new Request('https://x.test', { headers: { 'If-None-Match': computeEtag('abc', { weak: false }) } }), 'abc');
  assert.equal(explicitStrong.status, 304);
  const weakAgainstStrong = withEtag(new Request('https://x.test', { headers: { 'If-None-Match': computeEtag('abc') } }), 'abc', { weak: false });
  assert.equal(weakAgainstStrong.status, 304);
});

test('JSON client serializes requests, parses responses, and raises HttpError', async () => {
  const calls = [];
  const client = createJsonClient({ baseUrl: 'https://api.test/v1/', headers: { Authorization: 'Bearer a' }, fetchImpl: async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith('/empty')) return new Response(null, { status: 204 });
    if (url.endsWith('/bad')) return Response.json({ code: 'bad.input', message: 'Sai dữ liệu', detail: { field: 'tên' } }, { status: 422 });
    return Response.json({ ok: true });
  } });
  assert.deepEqual(await client.get('/users'), { ok: true });
  assert.equal(calls[0].url, 'https://api.test/v1/users');
  assert.equal(calls[0].init.headers.get('authorization'), 'Bearer a');
  assert.deepEqual(await client.post('/items', { name: 'Đèn' }, { headers: { 'X-Call': 'yes' } }), { ok: true });
  assert.equal(calls[1].init.body, JSON.stringify({ name: 'Đèn' }));
  assert.equal(calls[1].init.headers.get('content-type'), 'application/json');
  assert.equal(calls[1].init.headers.get('x-call'), 'yes');
  assert.equal(await client.get('/empty'), null);
  await assert.rejects(client.get('/bad'), (error) => error instanceof HttpError && error.code === 'bad.input' && error.status === 422 && error.detail.field === 'tên');
  const serverError = createJsonClient({ fetchImpl: async () => new Response('oops', { status: 503 }) });
  await assert.rejects(serverError.get('/'), (error) => error instanceof HttpError && error.status === 503);
});

test('JSON client applies timeout, retry, and concurrent GET single-flight', async () => {
  let attempts = 0;
  const retrying = createJsonClient({ timeoutMs: 1000, retry: { attempts: 3, baseMs: 0, jitter: 0, sleep: async () => {} }, fetchImpl: async () => {
    attempts += 1;
    if (attempts === 1) return new Response('{}', { status: 503 });
    if (attempts === 2) throw new TypeError('transient network error');
    return Response.json({ attempt: attempts });
  } });
  assert.deepEqual(await retrying.get('/retry'), { attempt: 3 });
  assert.equal(attempts, 3);

  let timedSignal;
  const timed = createJsonClient({ timeoutMs: 10, fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
    timedSignal = init.signal;
    init.signal.addEventListener('abort', () => reject(init.signal.reason ?? new Error('aborted')), { once: true });
  }) });
  await assert.rejects(timed.get('/slow'), (error) => error.code === 'resilience.timeout' || error.name === 'AbortError');
  assert.equal(timedSignal.aborted, true);

  let calls = 0;
  const deduped = createJsonClient({ dedupeGet: true, fetchImpl: async () => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 5));
    return Response.json({ shared: true });
  } });
  const results = await Promise.all([deduped.get('https://api.test/same'), deduped.get('https://api.test/same')]);
  assert.deepEqual(results, [{ shared: true }, { shared: true }]);
  assert.equal(calls, 1);
});

test('createJsonClient separates GET dedupe by headers and times out stalled body reads', async () => {
  let calls = 0;
  const authClient = createJsonClient({
    baseUrl: 'https://api.example.test',
    dedupeGet: true,
    fetchImpl: async (_url, init) => {
      calls += 1;
      const auth = new Headers(init.headers).get('authorization');
      await new Promise((r) => setTimeout(r, 15));
      return new Response(JSON.stringify({ auth }), { status: 200 });
    },
  });
  const [r1, r2, r3] = await Promise.all([
    authClient.get('/me', { headers: { Authorization: 'Bearer a' } }),
    authClient.get('/me', { headers: { Authorization: 'Bearer a' } }),
    authClient.get('/me', { headers: { Authorization: 'Bearer b' } }),
  ]);
  assert.equal(calls, 2, 'same headers dedupe, different Authorization header must not share flight');
  assert.equal(r1.auth, 'Bearer a');
  assert.equal(r2.auth, 'Bearer a');
  assert.equal(r3.auth, 'Bearer b');

  const slowBodyClient = createJsonClient({
    baseUrl: 'https://api.example.test',
    timeoutMs: 25,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: () => new Promise(() => {}),
    }),
  });
  await assert.rejects(() => slowBodyClient.get('/stalled-body'), /timed out|timeout|abort/i);
});
