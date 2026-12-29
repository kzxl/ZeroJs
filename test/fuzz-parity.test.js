import test from 'node:test';
import assert from 'node:assert/strict';
import { createMulberry32 } from '../src/rng/index.js';
import { encode, streamSync, crc16 } from '../src/wire/index.js';
import { ByteWriter, ByteReader, toBase64Url, fromBase64Url, toHex, fromHex } from '../src/bytes/index.js';
import { RingDeque } from '../src/collections/index.js';

const rng = createMulberry32(20261229); const rand = (n) => rng.nextInt(0, n - 1);
test('500 randomized ZeroWire frames recover through noise and chunk splits', () => {
  const frames = []; const bytes = [];
  for (let i = 0; i < 500; i++) {
    const payload = Uint8Array.from({ length: rand(257) }, () => rand(256));
    const frame = encode({ seq: rand(256), msgId: rand(65536), payload }); frames.push(frame);
    for (let j = 0, len = rand(8); j < len; j++) bytes.push(rand(256));
    bytes.push(0xaa, 0x55, 0, 255); bytes.push(...frame);
  }
  const stream = Uint8Array.from(bytes); const found = []; let pending = new Uint8Array();
  for (let pos = 0; pos < stream.length;) {
    const end = Math.min(stream.length, pos + 1 + rand(19)); const chunk = stream.subarray(pos, end); pos = end;
    const merged = new Uint8Array(pending.length + chunk.length); merged.set(pending); merged.set(chunk, pending.length); pending = merged;
    while (pending.length) { const result = streamSync(pending); if (!result.ok) { pending = pending.slice(result.consumed); break; } found.push(encode(result.frame)); pending = pending.slice(result.consumed); }
  }
  assert.equal(found.length, frames.length); for (let i = 0; i < frames.length; i++) assert.deepEqual(found[i], frames[i]);
});
test('500 randomized byte, varuint, base64url, and hex round trips', () => {
  for (let i = 0; i < 500; i++) {
    const value = rand(0x100000); const writer = new ByteWriter(); writer.writeVarUint(value); const encoded = writer.toUint8Array();
    assert.equal(new ByteReader(encoded).readVarUint(), value);
    const bytes = Uint8Array.from({ length: rand(257) }, () => rand(256));
    assert.deepEqual(fromBase64Url(toBase64Url(bytes)), bytes); assert.deepEqual(fromHex(toHex(bytes)), bytes);
  }
});
test('1,000 randomized RingDeque operations match an Array', () => {
  const deque = new RingDeque({ initialCapacity: 4 }); const reference = [];
  for (let i = 0; i < 1000; i++) {
    const op = rand(4); const value = rand(10000);
    if (op === 0) { deque.push(value); reference.push(value); }
    else if (op === 1) { deque.pushFront(value); reference.unshift(value); }
    else if (op === 2) assert.equal(deque.shift(), reference.shift());
    else assert.equal(deque.pop(), reference.pop());
    assert.deepEqual(deque.toArray(), reference);
  }
});
test('ZeroGo wire parity vector Frame{Seq:1, MsgID:2, Payload:"abc"}', () => {
  const bytes = encode({ seq: 1, msgId: 2, payload: new TextEncoder().encode('abc') });
  assert.equal(toHex(bytes), 'aa55010203006162635b2c'); assert.equal(crc16(bytes, 0, 9), 0x2c5b);
});
