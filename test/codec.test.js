import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPatch, decodePatch, decodeSnapshot, diffState, encodePatch, encodeSnapshot } from '../src/codec/index.js';

test('snapshot round trips supported values and Vietnamese UTF-8', () => {
  const value = { 'chào': ['tiếng Việt', null, undefined, false, true, 0, -9, 1.25, new Uint8Array([0, 255])] };
  const decoded = decodeSnapshot(encodeSnapshot(value));
  assert.equal(decoded['chào'][0], 'tiếng Việt'); assert.equal(decoded['chào'][1], null); assert.equal(decoded['chào'][2], undefined);
  assert.deepEqual([...decoded['chào'][8]], [0, 255]); assert.equal(decoded['chào'][7], 1.25);
});
test('interned repeated keys make snapshot smaller than JSON', () => {
  const value = Array.from({ length: 30 }, (_, i) => ({ repeatedLongKey: `value-${i}` }));
  assert.ok(encodeSnapshot(value).length < new TextEncoder().encode(JSON.stringify(value)).length);
});
test('snapshot rejects bad magic, version, and truncation', () => {
  assert.throws(() => decodeSnapshot(new Uint8Array([0, 0, 1])), RangeError);
  assert.throws(() => decodeSnapshot(new Uint8Array([0x5a, 0x43, 2])), RangeError);
  assert.throws(() => decodeSnapshot(new Uint8Array([0x5a, 0x43, 1])), RangeError);
});
test('deep patches apply immutably and encode', () => {
  const base = { nested: { keep: 1, change: 2 }, gone: true }; const patch = diffState(base, { nested: { keep: 1, change: 3 }, added: 'x' });
  assert.deepEqual(applyPatch(base, decodePatch(encodePatch(patch))), { nested: { keep: 1, change: 3 }, added: 'x' });
  assert.deepEqual(base, { nested: { keep: 1, change: 2 }, gone: true }); assert.equal(diffState(base, base), null);
});
