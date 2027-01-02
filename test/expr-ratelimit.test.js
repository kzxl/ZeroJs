import test from 'node:test';
import assert from 'node:assert/strict';
import { compileExpr, evalExpr, ExprError } from '../src/expr/index.js';
import { createSlidingWindowLimiter, createGcraLimiter, rateLimitHeaders } from '../src/ratelimit/index.js';
import { createMemoryBackend } from '../src/storage/index.js';

test('expr: precedence, short-circuit, builtins, custom functions, and security guards', () => {
  assert.equal(evalExpr('2 + 3 * 4 ** 2'), 50);
  assert.equal(evalExpr('a > 0 ? a * 2 : 0', { a: 5 }), 10);
  assert.equal(evalExpr('false && boom()', {}, { functions: { boom: () => { throw new Error('called'); } } }), false);
  assert.equal(evalExpr('missing ?? "fallback"'), 'fallback');
  assert.equal(evalExpr('clamp(atk * 1.5 - def, 1, 100)', { atk: 20, def: 5 }), 25);
  assert.equal(evalExpr('user.stats[0] + len(user.name)', { user: { name: 'An', stats: [10] } }), 12);

  assert.throws(() => compileExpr('a.__proto__'), ExprError);
  assert.throws(() => compileExpr('constructor'), ExprError);
  assert.throws(() => evalExpr('a[k]', { a: {}, k: '__proto__' }), (e) => e.code === 'expr.forbidden');
  assert.throws(() => evalExpr('1 + 1 + 1 + 1', {}, { maxOps: 2 }), (e) => e.code === 'expr.limit');
});

test('ratelimit: sliding window, GCRA burst/refill, and headers', async () => {
  let t = 10_000;
  const sw = createSlidingWindowLimiter({ backend: createMemoryBackend({ now: () => t }), limit: 2, windowMs: 1000, now: () => t });
  assert.equal((await sw.check('ip:1')).allowed, true);
  assert.equal((await sw.check('ip:1')).allowed, true);
  const blocked = await sw.check('ip:1');
  assert.equal(blocked.allowed, false);
  assert.ok(rateLimitHeaders(blocked)['Retry-After']);
  t += 2000;
  assert.equal((await sw.check('ip:1')).allowed, true);

  let gt = 0;
  const gcra = createGcraLimiter({ backend: createMemoryBackend({ now: () => gt }), ratePerSec: 1, burst: 2, now: () => gt });
  assert.equal((await gcra.check('u1')).allowed, true);
  assert.equal((await gcra.check('u1')).allowed, true);
  assert.equal((await gcra.check('u1')).allowed, false);
  gt += 1000;
  assert.equal((await gcra.check('u1')).allowed, true);
});
