import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aesGcmEncrypt,
  aesGcmDecrypt,
  pbkdf2Derive,
  hkdfDerive,
  signJwt,
  decodeJwt,
  verifyJwt,
  totpGenerate,
  totpVerify,
} from '../src/crypto/index.js';
import { uuidV7, parseUuidV7, ulid, decodeUlidTime, createSnowflake, nanoid } from '../src/id/index.js';

test('crypto: AES-GCM round-trip and AAD tamper detection', async () => {
  const key = new Uint8Array(32).fill(7);
  const sealed = await aesGcmEncrypt('Cửu Châu Huyền Lục', key, { aad: 'save:v1' });
  const plain = await aesGcmDecrypt(sealed, key, { aad: 'save:v1' });
  assert.equal(new TextDecoder().decode(plain), 'Cửu Châu Huyền Lục');
  await assert.rejects(() => aesGcmDecrypt(sealed, key, { aad: 'wrong' }), (e) => e.code === 'crypto.decrypt_failed');
  const tampered = sealed.slice();
  tampered[tampered.length - 1] ^= 1;
  await assert.rejects(() => aesGcmDecrypt(tampered, key, { aad: 'save:v1' }), (e) => e.code === 'crypto.decrypt_failed');
});

test('crypto: PBKDF2 and HKDF are deterministic', async () => {
  const k1 = await pbkdf2Derive('secret', 'salt', { iterations: 1000, length: 32 });
  const k2 = await pbkdf2Derive('secret', 'salt', { iterations: 1000, length: 32 });
  assert.deepEqual(k1, k2);
  const h1 = await hkdfDerive(k1, { salt: 's', info: 'i', length: 16 });
  const h2 = await hkdfDerive(k1, { salt: 's', info: 'i', length: 16 });
  assert.deepEqual(h1, h2);
  assert.equal(h1.length, 16);
});

test('crypto: JWT HS256 & ES256 sign, decode, verify, and claim rejection', async () => {
  let now = 1_700_000_000_000;
  const tok = await signJwt({ sub: 'u1', role: 'admin' }, 'jwt-secret', {
    expiresInSec: 60,
    notBeforeSec: 0,
    issuer: 'zerojs',
    audience: ['web', 'edge'],
    now: () => now,
  });
  const decoded = decodeJwt(tok);
  assert.equal(decoded?.header.alg, 'HS256');
  assert.equal(decoded?.payload.role, 'admin');

  const ok = await verifyJwt(tok, 'jwt-secret', { issuer: 'zerojs', audience: 'edge', now: () => now });
  assert.equal(ok?.payload.sub, 'u1');
  assert.equal(await verifyJwt(tok, 'wrong-secret', { now: () => now }), null);
  assert.equal(await verifyJwt(tok, 'jwt-secret', { issuer: 'other', now: () => now }), null);
  assert.equal(await verifyJwt(tok, 'jwt-secret', { now: () => now + 61_000 }), null);

  // ES256
  const pair = await globalThis.crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  const esTok = await signJwt({ uid: 9 }, pair.privateKey, { alg: 'ES256', expiresInSec: 30, now: () => now });
  const esOk = await verifyJwt(esTok, pair.publicKey, { alg: 'ES256', now: () => now });
  assert.equal(esOk?.payload.uid, 9);
  assert.equal(await verifyJwt(esTok, pair.publicKey, { alg: 'HS256', now: () => now }), null);
});

test('crypto: TOTP matches RFC 6238 SHA-1 vector and verify window', async () => {
  const secret = new TextEncoder().encode('12345678901234567890');
  const code = await totpGenerate(secret, { timeMs: 59_000, digits: 8, algorithm: 'SHA-1' });
  assert.equal(code, '94287082');

  const ok = await totpVerify(code, secret, { timeMs: 89_000, digits: 8, window: 1, algorithm: 'SHA-1' });
  assert.deepEqual(ok, { valid: true, delta: -1 });
  const bad = await totpVerify('00000000', secret, { timeMs: 59_000, digits: 8, window: 1, algorithm: 'SHA-1' });
  assert.deepEqual(bad, { valid: false, delta: null });
});

test('id: uuidV7, ulid, snowflake, and nanoid', () => {
  const t = 1_750_000_000_000;
  const u1 = uuidV7({ now: () => t });
  const u2 = uuidV7({ now: () => t });
  assert.ok(u1 < u2, 'UUIDv7 must be monotonic within same ms');
  assert.equal(parseUuidV7(u1).timestampMs, t);
  assert.throws(() => parseUuidV7('not-a-uuid'), RangeError);

  const l1 = ulid({ now: () => t });
  const l2 = ulid({ now: () => t });
  assert.equal(l1.length, 26);
  assert.ok(l1 < l2, 'ULID must be monotonic within same ms');
  assert.equal(decodeUlidTime(l1), t);
  assert.throws(() => decodeUlidTime('bad!'), RangeError);

  let sfTime = 1_750_000_000_000;
  const sf = createSnowflake({ datacenterId: 3, workerId: 7, now: () => sfTime });
  const s1 = sf.next();
  const s2 = sf.next();
  assert.ok(s2 > s1);
  assert.deepEqual(sf.parse(s2), { timestampMs: sfTime, datacenterId: 3, workerId: 7, sequence: 1 });
  sfTime -= 5;
  assert.throws(() => sf.next(), RangeError);

  const n = nanoid(32, 'abcdef');
  assert.equal(n.length, 32);
  assert.match(n, /^[a-f]{32}$/);
});
