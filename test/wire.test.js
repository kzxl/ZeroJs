import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CRC_SIZE,
  HEADER_SIZE,
  MAX_FRAME_SIZE,
  MAX_PAYLOAD,
  MIN_FRAME_SIZE,
  SOF0,
  SOF1,
  ZeroWireError,
  crc16,
  decode,
  decodeInto,
  encode,
  encodeInto,
  encodedSize,
  streamSync,
} from '../src/wire/index.js';

const textEncoder = new TextEncoder();

test('CRC16 matches ZeroC and ZeroGo vectors', () => {
  assert.equal(crc16(new Uint8Array()), 0);
  assert.equal(crc16(textEncoder.encode('123456789')), 0x29B1);
  const bytes = Uint8Array.of(0x00, 0x31, 0x32, 0x33, 0x34, 0xFF);
  assert.equal(crc16(bytes, 1, 4), crc16(textEncoder.encode('1234')));
});

test('frame sizes and round trips cover empty, normal, and max payloads', () => {
  assert.equal(encodedSize(0), MIN_FRAME_SIZE);
  assert.equal(encodedSize(MAX_PAYLOAD), MAX_FRAME_SIZE);
  for (const payload of [new Uint8Array(), textEncoder.encode('zero wire'), Uint8Array.from({ length: MAX_PAYLOAD }, (_, i) => i)]) {
    const source = { seq: 255, msgId: 17, payload };
    const raw = encode(source);
    const decoded = decode(raw);
    assert.equal(decoded.seq, source.seq);
    assert.equal(decoded.msgId, source.msgId);
    assert.equal(decoded.payloadLength, payload.length);
    assert.deepEqual(decoded.payload, payload);
    assert.equal(raw[0], SOF0);
    assert.equal(raw[1], SOF1);
  }
  assert.throws(() => encode({ seq: 0, msgId: 0, payload: new Uint8Array(257) }),
    (error) => error instanceof ZeroWireError && error.code === 'wire.payload_too_large');
});

test('empty payload frame CRC hashes the six byte header', () => {
  const raw = encode({ seq: 9, msgId: 3, payload: new Uint8Array() });
  const expected = crc16(raw, 0, HEADER_SIZE);
  assert.notEqual(expected, 0);
  assert.equal(raw[HEADER_SIZE] | (raw[HEADER_SIZE + 1] << 8), expected);
});

test('encodeInto and decodeInto reuse caller buffers and support zero-copy views', () => {
  const payload = textEncoder.encode('reuse');
  const source = { seq: 4, msgId: 8, payload };
  const dst = new Uint8Array(encodedSize(payload.length) + 2);
  const written = encodeInto(source, dst, 1);
  assert.equal(written, encodedSize(payload.length));
  const out = { seq: 0, msgId: 0, payloadLength: 0, payload: new Uint8Array() };
  const payloadBuf = new Uint8Array(payload.length + 2);
  assert.equal(decodeInto(dst, out, payloadBuf, 1, written), written);
  assert.equal(out.seq, source.seq);
  assert.equal(out.msgId, source.msgId);
  assert.equal(out.payloadLength, payload.length);
  assert.equal(out.payload.buffer, payloadBuf.buffer);
  assert.deepEqual(out.payload, payload);
  decodeInto(dst, out, null, 1, written);
  assert.equal(out.payload.buffer, dst.buffer);
  assert.deepEqual(out.payload, payload);
  assert.throws(() => encodeInto(source, new Uint8Array(written - 1)),
    (error) => error instanceof ZeroWireError && error.code === 'wire.buffer_too_small');
});

test('decode rejects invalid SOF, CRC mismatch, truncation, and undersized payload buffer', () => {
  const raw = encode({ seq: 2, msgId: 5, payload: textEncoder.encode('data') });
  const badSof = raw.slice(); badSof[0] ^= 0xFF;
  assert.throws(() => decode(badSof), (error) => error.code === 'wire.corrupted');
  const badCrc = raw.slice(); badCrc[HEADER_SIZE] ^= 1;
  assert.throws(() => decode(badCrc), (error) => error.code === 'wire.corrupted');
  assert.throws(() => decode(raw.subarray(0, raw.length - 1)), (error) => error.code === 'wire.incomplete');
  const out = { seq: 0, msgId: 0, payloadLength: 0, payload: new Uint8Array() };
  assert.throws(() => decodeInto(raw, out, new Uint8Array(3)),
    (error) => error.code === 'wire.buffer_too_small');
});

test('streamSync skips noise and false SOF candidates across valid frames', () => {
  const first = encode({ seq: 1, msgId: 2, payload: textEncoder.encode('one') });
  const second = encode({ seq: 3, msgId: 4, payload: textEncoder.encode('two') });
  const stream = new Uint8Array(3 + 4 + first.length + 2 + second.length);
  stream.set([0x00, SOF0, 0x99], 0);
  stream.set([SOF0, SOF1, 0x00, 0x00], 3);
  stream.set(first, 7);
  stream.set([0x77, 0x66], 7 + first.length);
  stream.set(second, 9 + first.length);
  const one = streamSync(stream);
  assert.equal(one.ok, true);
  if (!one.ok) assert.fail('expected first frame');
  assert.equal(one.frame.seq, 1);
  assert.equal(one.consumed, 7 + first.length);
  const two = streamSync(stream.subarray(one.consumed));
  assert.equal(two.ok, true);
  if (!two.ok) assert.fail('expected second frame');
  assert.equal(two.frame.seq, 3);
  assert.equal(two.consumed, 2 + second.length);
});

test('streamSync retains a trailing SOF0 across split chunks', () => {
  const frame = encode({ seq: 12, msgId: 34, payload: textEncoder.encode('split') });
  const first = streamSync(Uint8Array.of(0x10, 0x20, SOF0));
  assert.deepEqual(first, { ok: false, code: 'wire.incomplete', consumed: 2 });
  const combined = new Uint8Array(1 + frame.length);
  combined[0] = SOF0;
  combined.set(frame.subarray(1), 1);
  const result = streamSync(combined);
  assert.equal(result.ok, true);
  if (!result.ok) assert.fail('expected split frame');
  assert.equal(result.frame.seq, 12);
  assert.equal(result.consumed, frame.length);
});
