import test from 'node:test';
import assert from 'node:assert/strict';
import { stripDiacritics, slugify, formatInt, formatIntSafe, formatCompact, normalizeSearch, formatBytes, fuzzyScore, escapeHtml, truncate } from '../src/text/index.js';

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
test('formatIntSafe rounds, coerces numeric input, and falls back instead of throwing', () => {
  assert.equal(formatIntSafe(1250000), '1.250.000');
  assert.equal(formatIntSafe(1234.6), '1.235');
  assert.equal(formatIntSafe(-0.4), '0');
  assert.equal(formatIntSafe('  -4200 '), '-4.200');
  assert.equal(formatIntSafe(1000n), '1.000');
  assert.equal(formatIntSafe(1000, { sign: true, sep: ',' }), '+1,000');
  for (const bad of [null, undefined, '', '   ', 'abc', NaN, Infinity, -Infinity, {}, [], true, Number.MAX_SAFE_INTEGER + 2, 1e300]) {
    assert.equal(formatIntSafe(bad), '0', `value ${String(bad)}`);
  }
  assert.equal(formatIntSafe(null, { fallback: '—' }), '—');
  assert.equal(formatIntSafe(Number.MAX_SAFE_INTEGER), '9.007.199.254.740.991');
  // formatInt stays strict.
  assert.throws(() => formatInt(1.5), RangeError);
  assert.throws(() => formatInt(/** @type {any} */ ('1')), RangeError);
});
test('formatCompact scales tiers, trims zeros, and handles sign/fallback', () => {
  assert.equal(formatCompact(0), '0');
  assert.equal(formatCompact(999), '999');
  assert.equal(formatCompact(2000), '2K');
  assert.equal(formatCompact(12500), '12,5K');
  assert.equal(formatCompact(-3400), '-3,4K');
  assert.equal(formatCompact(1500000), '1,5M');
  assert.equal(formatCompact(2.5e9), '2,5B');
  assert.equal(formatCompact(7e12), '7T');
  assert.equal(formatCompact(5e15), '5000T');
  assert.equal(formatCompact(999999), '1M');
  assert.equal(formatCompact(999.96), '1K');
  assert.equal(formatCompact(12.34), '12,3');
  assert.equal(formatCompact(-0.01), '0');
  assert.equal(formatCompact(1234, { decimals: 2, decimalSep: '.' }), '1.23K');
  assert.equal(formatCompact(1234, { decimals: 0 }), '1K');
  assert.equal(formatCompact(4500, { sign: true }), '+4,5K');
  assert.equal(formatCompact(-4500, { sign: true }), '-4,5K');
  assert.equal(formatCompact(0, { sign: true }), '0');
  assert.equal(formatCompact(1500, { units: ['', ' nghìn', ' triệu'] }), '1,5 nghìn');
  assert.equal(formatCompact('12500'), '12,5K');
  for (const bad of [null, undefined, '', 'x', NaN, Infinity]) assert.equal(formatCompact(bad, { fallback: '-' }), '-');
  assert.equal(formatCompact(1e300), '1,0e+300');
  assert.equal(formatCompact(-2.5e34, { decimals: 1 }), '-2,5e+34');
  assert.throws(() => formatCompact(1, { decimals: -1 }), RangeError);
  assert.throws(() => formatCompact(1, { units: [] }), RangeError);
});
test('normalizeSearch strips diacritics, lowercases, trims, and collapses whitespace', () => {
  assert.equal(normalizeSearch('  Đặng   Thị\tHồng\nÁnh  '), 'dang thi hong anh');
  assert.equal(normalizeSearch(null), '');
  assert.equal(normalizeSearch(undefined), '');
  assert.equal(normalizeSearch(42), '42');
  assert.equal(normalizeSearch('ĐƯỜNG'), 'duong');
});
