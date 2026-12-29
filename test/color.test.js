import test from 'node:test';
import assert from 'node:assert/strict';
import {
  packRgba,
  unpackRgba,
  packAbgr,
  rgbaToAbgr,
  abgrToRgba,
  parseHexColor,
  toHexColor,
  lerpRgba,
  blendOver,
  premultiplyRgba,
  rgbToHsl,
  hslToRgb,
  relativeLuminance,
  contrastRatio,
  meetsWcagAA,
} from '../src/color/index.js';

test('RGBA packing, unpacking and ABGR endianness', () => {
  assert.equal(packRgba(300, -1, 128, 64), 0xff008040);
  assert.deepEqual(unpackRgba(0x12345678), { r: 0x12, g: 0x34, b: 0x56, a: 0x78 });
  assert.equal(packAbgr(0x12, 0x34, 0x56, 0x78), 0x78563412);
  assert.equal(rgbaToAbgr(0x12345678), 0x78563412);
  assert.equal(abgrToRgba(0x78563412), 0x12345678);
});

test('hex formats parse and serialize', () => {
  assert.equal(parseHexColor('#abc'), 0xaabbccff);
  assert.equal(parseHexColor('#abcd'), 0xaabbccdd);
  assert.equal(parseHexColor('#123456'), 0x123456ff);
  assert.equal(parseHexColor('#12345678'), 0x12345678);
  assert.equal(toHexColor(0x12345678), '#123456');
  assert.equal(toHexColor(0x12345678, true), '#12345678');
  assert.throws(() => parseHexColor('#12xz'), RangeError);
  assert.throws(() => parseHexColor('123456'), RangeError);
});

test('interpolation, source-over blend and premultiplication', () => {
  assert.equal(lerpRgba(0x00000000, 0xffffffff, 0.5), 0x80808080);
  assert.equal(lerpRgba(0x00000000, 0xffffffff, 2), 0xffffffff);
  assert.equal(blendOver(0xff000080, 0x0000ffff), 0x80007fff);
  assert.equal(blendOver(0x123456ff, 0xdeadbeff), 0x123456ff);
  assert.equal(blendOver(0x12345600, 0xdeadbeff), 0xdeadbeff);
  assert.equal(premultiplyRgba(0xff804080), 0x80402080);
});

test('HSL round trip and WCAG contrast thresholds', () => {
  const hsl = rgbToHsl(30, 120, 210);
  const rgb = hslToRgb(hsl.h, hsl.s, hsl.l);
  assert.deepEqual(rgb, { r: 30, g: 120, b: 210 });
  assert.equal(relativeLuminance(0xffffffff), 1);
  assert.equal(contrastRatio(0xffffffff, 0x000000ff), 21);
  assert.equal(meetsWcagAA(0x767676ff, 0xffffffff), true);
  assert.equal(meetsWcagAA(0x777777ff, 0xffffffff), false);
  assert.equal(meetsWcagAA(0x777777ff, 0xffffffff, true), true);
  assert.equal(meetsWcagAA(0x888888ff, 0xffffffff), false);
  assert.equal(meetsWcagAA(0x888888ff, 0xffffffff, true), true);
});
