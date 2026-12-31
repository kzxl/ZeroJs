import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPatch, decodePatch, decodeSnapshot, diffState, encodePatch, encodeSnapshot, gzipBytes, gunzipBytes, BINARY_ENVELOPE_HEADER_SIZE, BINARY_ENVELOPE_FLAG_GZIP, isBinaryEnvelope, encodeBinaryEnvelope, decodeBinaryEnvelope } from '../src/codec/index.js';
import { crc32 } from '../src/hash/index.js';

test('snapshot round trips supported values and Vietnamese UTF-8', () => {
  const value = { 'chào': ['tiếng Việt', null, undefined, false, true, 0, -9, 1.25, new Uint8Array([0, 255])] };
  const decoded = decodeSnapshot(encodeSnapshot(value));
  assert.equal(decoded['chào'][0], 'tiếng Việt'); assert.equal(decoded['chào'][1], null); assert.equal(decoded['chào'][2], undefined);
  assert.deepEqual([...decoded['chào'][8]], [0, 255]); assert.equal(decoded['chào'][7], 1.25);
});
test('snapshot encodes in one pass with stable v1 header and safe proto key', () => {
  const value = {
    repeated: ['chào', 'chào', { again: 'chào', bytes: new Uint8Array([0, 127, 255]) }],
    values: [undefined, -12, 2.5, null],
  };
  Object.defineProperty(value, '__proto__', { value: { safe: true }, enumerable: true, writable: true, configurable: true });
  const encoded = encodeSnapshot(value);
  assert.deepEqual([...encoded.subarray(0, 3)], [0x5a, 0x43, 0x01]);
  const decoded = decodeSnapshot(encoded);
  assert.equal(Object.hasOwn(decoded, '__proto__'), true);
  assert.deepEqual(decoded['__proto__'], { safe: true });
  assert.deepEqual(decoded.repeated[0], 'chào');
  assert.deepEqual(decoded.repeated[1], 'chào');
  assert.deepEqual(decoded.repeated[2].bytes, new Uint8Array([0, 127, 255]));
  assert.equal(decoded.repeated[2].again, 'chào');
  assert.equal(decoded.values[0], undefined);
  assert.equal(decoded.values[1], -12);
  assert.equal(decoded.values[2], 2.5);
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

test('gzip helpers round trip and enforce decompressed size limit', async () => {
  const raw = new TextEncoder().encode('Vietnamese tiếng Việt '.repeat(100));
  assert.deepEqual(await gunzipBytes(await gzipBytes(raw)), raw);
  const bomb = await gzipBytes(new Uint8Array(200_000));
  await assert.rejects(gunzipBytes(bomb, { maxBytes: 4096 }), { code: 'codec.limit' });
  await assert.rejects(gunzipBytes(new Uint8Array([1, 2, 3])), { code: 'codec.corrupt' });
});

test('binary envelope uses the exact little-endian header and round trips both modes', async () => {
  const magic = 'ZENV';
  const raw = new TextEncoder().encode('chào thế giới '.repeat(100));
  const compressed = await encodeBinaryEnvelope(raw, { magic, version: 1, schemaVersion: 0x1234, minCompressBytes: 1 });
  assert.equal(BINARY_ENVELOPE_HEADER_SIZE, 18);
  assert.equal(isBinaryEnvelope(compressed, magic), true);
  assert.equal(compressed[4], 1);
  assert.equal(compressed[5], BINARY_ENVELOPE_FLAG_GZIP);
  const view = new DataView(compressed.buffer, compressed.byteOffset, compressed.byteLength);
  assert.equal(view.getUint16(6, true), 0x1234);
  assert.equal(view.getUint32(8, true), raw.length);
  assert.equal(view.getUint32(12, true), crc32(raw));
  assert.equal(view.getUint16(16, true), 0);
  const decoded = await decodeBinaryEnvelope(compressed, { magic });
  assert.equal(decoded.compressed, true);
  assert.equal(decoded.schemaVersion, 0x1234);
  assert.deepEqual(decoded.payload, raw);

  const plain = await encodeBinaryEnvelope(new Uint8Array([1, 2, 3]), { magic, compress: false, schemaVersion: 2 });
  assert.equal(plain[5], 0);
  assert.deepEqual((await decodeBinaryEnvelope(plain, { magic })).payload, new Uint8Array([1, 2, 3]));
});

test('binary envelope rejects malformed headers and checksum failures', async () => {
  const good = await encodeBinaryEnvelope(new Uint8Array([1, 2, 3]), { magic: 'TEST', compress: false });
  assert.equal(isBinaryEnvelope(good, 'NOPE'), false);
  await assert.rejects(decodeBinaryEnvelope(good, { magic: 'NOPE' }), { code: 'codec.corrupt' });
  const version = good.slice(); version[4] = 2;
  await assert.rejects(decodeBinaryEnvelope(version, { magic: 'TEST' }), { code: 'codec.corrupt' });
  const flags = good.slice(); flags[5] = 2;
  await assert.rejects(decodeBinaryEnvelope(flags, { magic: 'TEST' }), { code: 'codec.corrupt' });
  const oversized = good.slice(); new DataView(oversized.buffer).setUint32(8, 999, true);
  await assert.rejects(decodeBinaryEnvelope(oversized, { magic: 'TEST', maxRawBytes: 10 }), { code: 'codec.limit' });
  await assert.rejects(decodeBinaryEnvelope(good.subarray(0, 17), { magic: 'TEST' }), { code: 'codec.corrupt' });
  const crc = good.slice(); crc[12] ^= 0xff;
  await assert.rejects(decodeBinaryEnvelope(crc, { magic: 'TEST' }), { code: 'codec.corrupt' });
});
