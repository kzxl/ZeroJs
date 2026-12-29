import test from 'node:test';
import assert from 'node:assert/strict';
import { createLogger, createMemorySink, redactObject } from '../src/log/index.js';

test('level gating skips sink, clock, and redaction getters', () => {
  let writes = 0; let clocks = 0; const sink = { write() { writes++; } };
  const logger = createLogger({ level: 'error', sink, now() { clocks++; return 1; } });
  const data = Object.defineProperty({}, 'password', { enumerable: true, get() { throw Error('read'); } });
  logger.info('hidden', data); assert.equal(writes, 0); assert.equal(clocks, 0);
});
test('redaction is recursive, case insensitive, and cycle safe', () => {
  const value = { AccessToken: 'x', nested: [{ password: 'y' }] }; value.self = value;
  const out = redactObject(value); assert.equal(out.AccessToken, '[REDACTED]'); assert.equal(out.nested[0].password, '[REDACTED]'); assert.equal(out.self, out);
  const error = Object.assign(new Error('bad'), { code: 'E_BAD', token: 'hidden' });
  assert.deepEqual(redactObject(error), { name: 'Error', message: 'bad', code: 'E_BAD', token: '[REDACTED]' });
});
test('child fields and memory sink cap', () => {
  const sink = createMemorySink(2); const logger = createLogger({ sink, now: () => 7, fields: { app: 'zero' } });
  logger.child({ unit: 'child' }).info('hello', { token: 'x' });
  assert.equal(sink.entries()[0].unit, 'child'); assert.equal(sink.entries()[0].data.token, '[REDACTED]');
  sink.write({ n: 2 }); sink.write({ n: 3 }); assert.deepEqual(sink.entries().map((x) => x.n ?? x.msg), ['hello', 2, 3].slice(1));
  assert.equal(sink.size, 2); sink.clear(); assert.equal(sink.size, 0);
});
