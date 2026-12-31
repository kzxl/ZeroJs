import test from 'node:test';
import assert from 'node:assert/strict';
import { ByteReader, ByteWriter, concatBytes, equalBytes, fromBase64Url, fromHex, randomBytes, randomHex, randomId, randomUint32, readVarUint, toBase64Url, toHex, writeVarUint } from '../src/bytes/index.js';

test('hex and base64url round-trip empty, partial groups, and all byte values', () => {
  for (const bytes of [new Uint8Array(), Uint8Array.of(0), Uint8Array.of(0, 255), Uint8Array.of(0, 1, 2), Uint8Array.from({ length: 256 }, (_, i) => i)]) {
    assert.deepEqual(fromHex(toHex(bytes)), bytes);
    assert.deepEqual(fromBase64Url(toBase64Url(bytes)), bytes);
    assert.equal(toHex(bytes), Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(''));
    assert.equal(toBase64Url(bytes).includes('='), false);
  }
  for (const value of ['0', 'xyz', 'gg']) assert.throws(() => fromHex(value), RangeError);
  for (const value of ['a', 'a=', 'ab+', 'ab/']) assert.throws(() => fromBase64Url(value), RangeError);
});

test('byte equality and concatenation', () => {
  assert.equal(equalBytes(Uint8Array.of(1, 2), Uint8Array.of(1, 2)), true);
  assert.equal(equalBytes(Uint8Array.of(1), Uint8Array.of(1, 0)), false);
  assert.equal(equalBytes(Uint8Array.of(1), Uint8Array.of(2)), false);
  assert.deepEqual(concatBytes(Uint8Array.of(1), new Uint8Array(), Uint8Array.of(2, 3)), Uint8Array.of(1, 2, 3));
});

test('varuint boundaries, offset support, overflow and truncation', () => {
  for (const value of [0, 127, 128, 16384, Number.MAX_SAFE_INTEGER]) {
    const dst = new Uint8Array(12);
    const bytesWritten = writeVarUint(value, dst, 2);
    assert.deepEqual(readVarUint(dst.subarray(0, bytesWritten + 2), 2), { value, bytesRead: bytesWritten });
  }
  for (const value of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, NaN]) assert.throws(() => writeVarUint(value, new Uint8Array(10)), RangeError);
  assert.throws(() => writeVarUint(128, new Uint8Array(1)), RangeError);
  assert.throws(() => readVarUint(Uint8Array.of(0x80)), RangeError);
  assert.throws(() => readVarUint(Uint8Array.of(0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x10)), RangeError);
});

test('writer and reader round-trip primitives, UTF-8, growth, and views', () => {
  const source = new Uint8Array(64);
  const backing = source.subarray(8, 10);
  const writer = new ByteWriter(backing, { growable: true });
  writer.writeU8(255).writeU16LE(0x1234).writeU32LE(0x89abcdef).writeI32LE(-123456).writeF64LE(Math.PI)
    .writeVarUint(Number.MAX_SAFE_INTEGER).writeUtf8('Tiếng Việt 🌍');
  assert.ok(writer.length > backing.length);
  const encoded = writer.toUint8Array();
  const reader = new ByteReader(encoded);
  assert.equal(reader.readU8(), 255);
  assert.equal(reader.readU16LE(), 0x1234);
  assert.equal(reader.readU32LE(), 0x89abcdef);
  assert.equal(reader.readI32LE(), -123456);
  assert.equal(reader.readF64LE(), Math.PI);
  assert.equal(reader.readVarUint(), Number.MAX_SAFE_INTEGER);
  assert.equal(reader.readUtf8(), 'Tiếng Việt 🌍');
  assert.equal(reader.remaining, 0);
  assert.throws(() => reader.readU8(), RangeError);

  const tiny = new ByteWriter(1);
  tiny.writeBytes(Uint8Array.of(1, 2, 3));
  assert.notEqual(tiny.view().buffer, tiny.toUint8Array().buffer);
  const fixed = new ByteWriter(1, { growable: false });
  assert.throws(() => fixed.writeU16LE(1), RangeError);
  assert.equal(fixed.reset(), fixed);
});

test('reader respects non-zero byteOffset and returns zero-copy views', () => {
  const storage = Uint8Array.of(90, 91, 1, 2, 3, 92);
  const bytes = storage.subarray(2, 5);
  const reader = new ByteReader(bytes);
  const view = reader.readBytesView(2);
  assert.equal(view.buffer, bytes.buffer);
  assert.equal(view.byteOffset, bytes.byteOffset);
  assert.deepEqual(view, Uint8Array.of(1, 2));
  assert.deepEqual(reader.readBytes(1), Uint8Array.of(3));
  assert.throws(() => reader.skip(-1), RangeError);
});

test('secure random byte, hex, uint32, and URL-safe ID helpers', () => {
  assert.equal(randomBytes(0).length, 0);
  assert.equal(randomBytes(32).length, 32);
  assert.equal(randomBytes(70000).length, 70000);
  assert.throws(() => randomBytes(-1), RangeError);
  const hex = randomHex(12);
  assert.equal(hex.length, 24);
  assert.match(hex, /^[0-9a-f]+$/);
  const uint32 = randomUint32();
  assert.equal(Number.isInteger(uint32), true);
  assert.equal(uint32 >= 0 && uint32 <= 0xffffffff, true);
  for (const length of [0, 1, 16, 37]) {
    const id = randomId(length);
    assert.equal(id.length, length);
    assert.match(id, /^[A-Za-z0-9_-]*$/);
  }
  assert.throws(() => randomId(-1), RangeError);
});

/** Temporarily hides globalThis.crypto; always restores the original descriptor. @param {() => void} fn */
function withoutCrypto(fn) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true, writable: true });
  try { fn(); } finally {
    if (descriptor) Object.defineProperty(globalThis, 'crypto', descriptor);
    else delete globalThis.crypto;
  }
}

test('fallback is ignored while Web Crypto is available', () => {
  let calls = 0;
  const fallback = () => { calls += 1; return 0; };
  assert.equal(randomBytes(16, { fallback }).length, 16);
  randomHex(4, { fallback }); randomUint32({ fallback }); randomId(8, { fallback });
  assert.equal(calls, 0);
});

test('fallback is used only when Web Crypto is unavailable; unchanged error otherwise', () => {
  withoutCrypto(() => {
    assert.equal(globalThis.crypto, undefined);
    for (const fn of [() => randomBytes(4), () => randomHex(), () => randomUint32(), () => randomId(), () => randomBytes(4, {})]) {
      assert.throws(fn, { name: 'Error', message: 'Secure random number generation is unavailable' });
    }
    // Byte-array fallback.
    const seen = [];
    const byteFallback = (len) => { seen.push(len); return Uint8Array.from({ length: len }, (_, i) => i + 1); };
    assert.deepEqual(randomBytes(5, { fallback: byteFallback }), Uint8Array.of(1, 2, 3, 4, 5));
    assert.equal(randomHex(3, { fallback: byteFallback }), '010203');
    assert.equal(randomUint32({ fallback: byteFallback }), 0x04030201);
    assert.equal(randomId(4, { fallback: byteFallback }), toBase64Url(Uint8Array.of(1, 2, 3)));
    assert.deepEqual(seen, [5, 3, 4, 3]);
    assert.throws(() => randomBytes(4, { fallback: () => new Uint8Array(3) }), RangeError);

    // uint32 generator fallback: used directly by randomUint32, expanded little-endian for bytes.
    let counter = 0;
    const words = [0xdeadbeef, 0x01020304, 0xffffffff];
    const u32 = () => words[counter++ % words.length];
    assert.equal(randomUint32({ fallback: u32 }), 0xdeadbeef);
    counter = 0;
    assert.deepEqual(randomBytes(6, { fallback: u32 }), Uint8Array.of(0xef, 0xbe, 0xad, 0xde, 0x04, 0x03));
    counter = 0;
    assert.equal(randomHex(4, { fallback: u32 }), 'efbeadde');
    counter = 0;
    assert.match(randomId(37, { fallback: u32 }), /^[A-Za-z0-9_-]{37}$/);
    assert.equal(randomBytes(0, { fallback: () => { throw new Error('must not be called'); } }).length, 0);

    assert.throws(() => randomBytes(4, { fallback: () => /** @type {any} */ ('x') }), TypeError);
    assert.throws(() => randomBytes(4, { fallback: () => NaN }), TypeError);
    assert.throws(() => randomUint32({ fallback: /** @type {any} */ (42) }), TypeError);
    assert.throws(() => randomBytes(-1, { fallback: byteFallback }), RangeError);
  });
  assert.equal(typeof globalThis.crypto?.getRandomValues, 'function', 'crypto must be restored');
  assert.equal(randomBytes(8).length, 8);
});
