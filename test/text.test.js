import test from 'node:test';
import assert from 'node:assert/strict';
import { stripDiacritics, slugify, formatInt, formatBytes, fuzzyScore, escapeHtml, truncate } from '../src/text/index.js';

test('Vietnamese normalization and slug boundaries', () => {
  assert.equal(stripDiacritics('Đặng Thị Hồng Ánh'), 'Dang Thi Hong Anh');
  assert.equal(slugify('  Đặng-Thị / Hồng Ánh! '), 'dang-thi-hong-anh');
  assert.equal(slugify('xin chào thế giới', { separator: '_', maxLength: 10 }), 'xin_chao_t');
});
test('integer and byte formatting handles bounds and signs', () => {
  assert.equal(formatInt(0), '0'); assert.equal(formatInt(1250000), '1.250.000'); assert.equal(formatInt(-4200), '-4.200');
  assert.equal(formatInt(1000, { sign: true }), '+1.000'); assert.equal(formatInt(1234567, { sep: ',' }), '1,234,567');
  assert.throws(() => formatInt(Number.MAX_SAFE_INTEGER + 1), RangeError);
  assert.equal(formatBytes(0), '0 B'); assert.equal(formatBytes(1536), '1.5 KB'); assert.equal(formatBytes(1024), '1.0 KB');
});
test('fuzzy scoring ranks prefix, boundaries, and consecutive matches', () => {
  assert.equal(fuzzyScore('xyz', 'abc'), 0);
  assert.ok(fuzzyScore('foo', 'foo bar') > fuzzyScore('foo', 'x f_o_o'));
  assert.ok(fuzzyScore('ab', 'ab') > fuzzyScore('ab', 'a---b'));
  assert.equal(fuzzyScore('dang', 'Đặng'), fuzzyScore('DANG', 'dang'));
});
test('HTML escaping and code-point truncation preserve Unicode', () => {
  assert.equal(escapeHtml(`&< >"'`), '&amp;&lt; &gt;&quot;&#39;');
  assert.equal(truncate('A😀BC', 3), 'A😀…'); assert.equal(Array.from(truncate('😀abc', 2)).length, 2);
  assert.equal(truncate('ok', 4), 'ok');
});
