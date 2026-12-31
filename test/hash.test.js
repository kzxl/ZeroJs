import test from 'node:test';
import assert from 'node:assert/strict';
import { fnv1a32, fnv1a64, fnv1a64Hex, hashCanonical, stableStringify, createFnv1a32, createFnv1a64, hashCanonical32, CRC32_TABLE, updateCrc32, crc32, crc32Hex, createCrc32 } from '../src/hash/index.js';

test('CRC-32 IEEE vectors, inputs, and incremental parity', () => {
  assert.equal(CRC32_TABLE.length, 256);
  assert.equal(crc32('123456789'), 0xcbf43926);
  assert.equal(crc32(''), 0);
  assert.equal(crc32(new Uint8Array()), 0);
  const text = 'Tiếng Việt 🌍';
  const bytes = new TextEncoder().encode(text);
  assert.equal(crc32(text), crc32(bytes));
  assert.equal(crc32(bytes.buffer), crc32(bytes));
  assert.equal(crc32(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)), crc32(bytes));
  assert.equal(crc32Hex('123456789'), 'cbf43926');
  assert.equal(updateCrc32(updateCrc32(0, '1234'), '56789'), 0xcbf43926);
  const streaming = createCrc32().update(bytes.subarray(0, 3)).update(bytes.subarray(3));
  assert.equal(streaming.digest(), crc32(bytes));
  assert.equal(streaming.digestHex(), crc32Hex(bytes));
  assert.equal(streaming.reset().digest(), 0);
});

test('Slicing-by-4 CRC-32 matches the naive loop across lengths and views', () => {
  const naive = (bytes) => {
    let state = 0xffffffff;
    for (const byte of bytes) state = (CRC32_TABLE[(state ^ byte) & 0xff] ^ (state >>> 8)) >>> 0;
    return (state ^ 0xffffffff) >>> 0;
  };
  assert.equal(crc32('123456789'), 0xcbf43926);
  for (let length = 0; length <= 67; length += 1) {
    const backing = Uint8Array.from({ length: length + 5 }, (_, index) => (index * 73 + length * 19) & 0xff);
    const view = backing.subarray(3, 3 + length);
    assert.equal(crc32(view), naive(view), `length ${length}`);
    assert.equal(updateCrc32(0, view), naive(view), `incremental length ${length}`);
  }
  for (const text of ['Tiếng Việt', 'Xin chào thế giới 🌍', 'Đường phố Hà Nội']) {
    const bytes = new TextEncoder().encode(text);
    assert.equal(crc32(text), naive(bytes));
  }
});

test('FNV-1a 32-bit and 64-bit vectors', () => {
  assert.equal(fnv1a32(''), 0x811c9dc5);
  assert.equal(fnv1a32('foobar'), 0xbf9cf968);
  assert.equal(fnv1a64(''), 0xcbf29ce484222325n);
  assert.equal(fnv1a64('foobar'), 0x85944171f73967e8n);
  assert.equal(fnv1a64Hex('foobar'), '85944171f73967e8');
});

test('byte and UTF-8 string inputs hash identically', () => {
  const value = 'Tiếng Việt 🌍';
  const bytes = new TextEncoder().encode(value);
  assert.equal(fnv1a32(bytes), fnv1a32(value));
  assert.equal(fnv1a64(bytes), fnv1a64(value));
});

test('canonical JSON sorts keys and hashes independently of insertion order', () => {
  assert.equal(stableStringify({ z: 1, a: 2 }), '{"a":2,"z":1}');
  assert.equal(hashCanonical({ z: 1, a: 2 }), hashCanonical({ a: 2, z: 1 }));
  assert.equal(hashCanonical({ a: 2 }), fnv1a64Hex(stableStringify({ a: 2 })));
});

test('shared references are allowed and circular references throw', () => {
  const shared = { value: 1 };
  assert.equal(stableStringify([shared, shared]), '[{"value":1},{"value":1}]');
  const circular = {}; circular.self = circular;
  assert.throws(() => stableStringify(circular), { name: 'TypeError', message: 'Converting circular structure to canonical JSON' });
});

test('undefined values and bigint use deterministic JSON encodings', () => {
  assert.equal(stableStringify({ absent: undefined, list: [undefined] }), '{"list":[null]}');
  assert.equal(stableStringify(12345678901234567890n), '"__bigint__:12345678901234567890"');
  assert.equal(stableStringify({ value: 9n }), '{"value":"__bigint__:9"}');
});
test('incremental hashers and canonical 32-bit hash',()=>{const a=createFnv1a32().update('foo').update('bar');assert.equal(a.digest(),fnv1a32('foobar'));assert.equal(a.digestHex(),'bf9cf968');assert.equal(a.reset().digest(),fnv1a32(''));const b=createFnv1a64().update('foo').update('bar');assert.equal(b.digest(),fnv1a64('foobar'));assert.equal(b.digestHex(),'85944171f73967e8');assert.equal(hashCanonical32({x:1}),fnv1a32(stableStringify({x:1})));});

test('streaming hashCanonical matches stableStringify on rich values and rejects cycles', () => {
  const sample = {
    z: 'Tiếng Việt "quote" \\ \n\t \u0007',
    a: [1, -2.5, true, false, null, undefined, 9007199254740993n, Number.NaN, Infinity],
    nested: { b: 2, a: undefined, c: { emoji: '🚀' } },
  };
  assert.equal(hashCanonical(sample), fnv1a64Hex(stableStringify(sample)));
  assert.equal(hashCanonical32(sample), fnv1a32(stableStringify(sample)));
  const circular = {};
  circular.self = circular;
  assert.throws(() => hashCanonical(circular), TypeError);
  assert.throws(() => hashCanonical32(circular), TypeError);
});
