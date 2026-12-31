import test from 'node:test';
import assert from 'node:assert/strict';
import { ZeroError, ok, err, errFrom, isOk, isErr, unwrap, unwrapOr } from '../src/result/index.js';
import { clamp, clampInt, assertSafeInt, addSafe, subSafe, mulSafe, divFloor, scalePermille, toDayIndex360, fromDayIndex360, addDays360 } from '../src/math/index.js';
import { createMulberry32, createSplitMix64 } from '../src/rng/index.js';

test('result helpers keep a stable shape and preserve errors', () => {
  assert.deepEqual(ok(7), { ok: true, value: 7, error: null });
  const failure = err('bad.input', 'bad', { field: 'x' });
  assert.equal(failure.ok, false);
  assert.equal(failure.value, null);
  assert.ok(failure.error instanceof ZeroError);
  assert.equal(failure.error.name, 'ZeroError');
  assert.equal(failure.error.code, 'bad.input');
  assert.deepEqual(failure.error.detail, { field: 'x' });
  assert.equal(isOk(ok(1)), true);
  assert.equal(isErr(failure), true);
  assert.equal(unwrap(ok(9)), 9);
  assert.throws(() => unwrap(failure), (e) => e === failure.error);
  assert.equal(unwrapOr(failure, 4), 4);
  assert.equal(unwrapOr(ok(3), 4), 3);
  assert.equal(errFrom(failure.error).error, failure.error);
  const wrapped = errFrom({ message: 'oops', code: 'x' });
  assert.equal(wrapped.error.code, 'x');
  assert.equal(wrapped.error.message, 'oops');
  assert.equal(errFrom('oops').error.code, 'error.unknown');
  assert.equal(errFrom('oops').error.message, 'oops');
});

test('ZeroError accepts { status, cause, meta, detail } options and stays legacy-compatible', () => {
  const root = new Error('root');
  const full = new ZeroError('http.not_found', 'missing', { status: 404, cause: root, meta: { route: '/x' }, detail: { id: 7 } });
  assert.equal(full.status, 404);
  assert.equal(full.cause, root);
  assert.deepEqual(full.meta, { route: '/x' });
  assert.deepEqual(full.detail, { id: 7 });
  assert.equal(full.message, 'missing');

  // No cause -> no own cause property; non-finite status -> undefined.
  const noCause = new ZeroError('c', 'm', { status: Number.NaN, meta: 1 });
  assert.equal(Object.hasOwn(noCause, 'cause'), false);
  assert.equal(noCause.status, undefined);
  assert.equal(noCause.meta, 1);
  assert.deepEqual(noCause.detail, { status: Number.NaN, meta: 1 }, 'detail falls back to the options object when absent');
  assert.equal(new ZeroError('c', 'm', { status: '500' }).status, undefined);
  assert.equal(new ZeroError('c', 'm', { status: Infinity }).status, undefined);

  // Null-prototype options are recognized.
  const nullProto = Object.assign(Object.create(null), { status: 418 });
  assert.equal(new ZeroError('c', 'm', nullProto).status, 418);

  // Legacy positional detail: unchanged.
  const legacy = new ZeroError('bad', 'bad', { field: 'x' });
  assert.deepEqual(legacy.detail, { field: 'x' });
  assert.equal(legacy.meta, null);
  assert.equal(Object.hasOwn(legacy, 'status'), false);
  assert.equal(Object.hasOwn(legacy, 'cause'), false);
  assert.equal(new ZeroError('a', 'b').detail, null);
  assert.deepEqual(new ZeroError('a', 'b', [1, 2]).detail, [1, 2]);
  assert.equal(new ZeroError('a', 'b', 'text').detail, 'text');
  class Custom { constructor() { this.status = 1; } }
  const inst = new Custom();
  const classDetail = new ZeroError('a', 'b', inst);
  assert.equal(classDetail.detail, inst, 'class instances are positional detail, not options');
  assert.equal(Object.hasOwn(classDetail, 'status'), false);

  // err forwards options.
  const viaErr = err('x.y', 'z', { status: 409, detail: 'dup' });
  assert.equal(viaErr.error.status, 409);
  assert.equal(viaErr.error.detail, 'dup');
});

test('errFrom preserves a finite numeric status from foreign errors', () => {
  const src = Object.assign(new Error('upstream'), { code: 'up.fail', status: 502 });
  const wrapped = errFrom(src);
  assert.equal(wrapped.error.code, 'up.fail');
  assert.equal(wrapped.error.message, 'upstream');
  assert.equal(wrapped.error.status, 502);
  assert.equal(wrapped.error.detail, null);
  assert.equal(Object.hasOwn(errFrom({ message: 'm', status: 'nope' }).error, 'status'), false);
  assert.equal(Object.hasOwn(errFrom({ message: 'm', status: Number.NaN }).error, 'status'), false);
  assert.equal(errFrom(null).error.message, 'null');
});

test('math integer helpers validate, clamp, and reject overflow', () => {
  assert.equal(clamp(5, 1, 4), 4);
  assert.equal(clampInt(2.9, 0, 3), 2);
  assert.equal(assertSafeInt(-2), -2);
  assert.equal(addSafe(2, 3), 5);
  assert.equal(subSafe(2, 3), -1);
  assert.equal(mulSafe(3, 4), 12);
  assert.equal(divFloor(-7, 3), -3);
  for (const fn of [() => assertSafeInt(1.2), () => addSafe(Number.MAX_SAFE_INTEGER, 1), () => subSafe(0, Number.MAX_SAFE_INTEGER + 1), () => mulSafe(Number.MAX_SAFE_INTEGER, 2), () => divFloor(1, 0), () => divFloor(1.2, 2)]) assert.throws(fn, RangeError);
});

test('permille supports modes, negative half-away rounding, and bigint fallback', () => {
  assert.equal(scalePermille(1, 500), 1);
  assert.equal(scalePermille(-1, 500), -1);
  assert.equal(scalePermille(1, 1499, 'floor'), 1);
  assert.equal(scalePermille(1, 1001, 'ceil'), 2);
  assert.equal(scalePermille(-1999, 1, 'trunc'), -1);
  assert.equal(scalePermille(Number.MAX_SAFE_INTEGER, 1000), Number.MAX_SAFE_INTEGER);
  assert.throws(() => scalePermille(Number.MAX_SAFE_INTEGER, 1001), RangeError);
  assert.throws(() => scalePermille(1, 1, 'bad'), RangeError);
  assert.throws(() => scalePermille(Number.MAX_SAFE_INTEGER, 2000), RangeError);
});

test('360-day calendar helpers round-trip and advance days', () => {
  for (const date of [{ year: 1, month: 1, day: 1 }, { year: 4, month: 12, day: 30 }, { year: 2, month: 7, day: 16 }]) assert.deepEqual(fromDayIndex360(toDayIndex360(date.year, date.month, date.day)), date);
  assert.deepEqual(addDays360({ year: 1, month: 1, day: 30 }, 1), { year: 1, month: 2, day: 1 });
  assert.deepEqual(fromDayIndex360(-2), { year: 1, month: 1, day: 1 });
});

test('Mulberry32 matches the reference sequence and restores state', () => {
  const rng = createMulberry32(123456789);
  assert.deepEqual(Array.from({ length: 5 }, () => rng.nextUint32()), [1107202814, 4169434471, 3372958138, 885470128, 1301683845]);
  const saved = rng.getState();
  const sample = rng.nextInt(1, 100);
  assert.ok(sample >= 1 && sample <= 100);
  rng.setState(saved);
  assert.equal(rng.nextInt(1, 100), sample);
  assert.equal(rng.pick(['a', 'b', 'c']) !== null, true);
  assert.equal(rng.pick([]), null);
  const list = [1, 2, 3, 4];
  assert.equal(rng.shuffleInPlace(list), list);
  assert.deepEqual([...list].sort(), [1, 2, 3, 4]);
});

test('SplitMix64 vectors, state round-trip, and collection helpers', () => {
  const rng = createSplitMix64(0n);
  assert.deepEqual(Array.from({ length: 3 }, () => rng.nextUint64()), [16294208416658607535n, 7960286522194355700n, 487617019471545679n]);
  const state = rng.getState();
  const expected = rng.nextUint64();
  rng.setState(state);
  assert.equal(rng.nextUint64(), expected);
  assert.equal(state.length, 16);
  const util = createSplitMix64('0x1');
  assert.equal(util.nextInt(2, 2), 2);
  assert.equal(util.pick([]), null);
  const array = [1, 2, 3];
  assert.equal(util.shuffleInPlace(array), array);
  assert.deepEqual([...array].sort(), [1, 2, 3]);
  assert.throws(() => createSplitMix64('xyz'), RangeError);
});

test('RNG chance and pickWeighted are deterministic and validate weights', () => {
  const m = createMulberry32(999);
  assert.equal(m.chance(0), false);
  assert.equal(m.chance(1), true);
  assert.throws(() => m.pickWeighted([]), RangeError);
  assert.throws(() => m.pickWeighted([{ value: 'a', weight: 0 }, { value: 'b', weight: -1 }]), RangeError);

  const table = [
    { value: 'common', weight: 70 },
    { value: 'rare', weight: 25 },
    { value: 'mythic', weight: 5 },
    { value: 'ignored', weight: 0 },
  ];
  const counts = { common: 0, rare: 0, mythic: 0, ignored: 0 };
  for (let i = 0; i < 4000; i += 1) counts[m.pickWeighted(table)] += 1;
  assert.equal(counts.ignored, 0);
  assert.ok(counts.common > counts.rare && counts.rare > counts.mythic && counts.mythic > 0);

  // weightOf selector on SplitMix64 returns original object
  const s1 = createSplitMix64(42n);
  const s2 = createSplitMix64(42n);
  const items = [{ id: 1, w: 3 }, { id: 2, w: 7 }];
  assert.deepEqual(
    Array.from({ length: 10 }, () => s1.pickWeighted(items, (x) => x.w)),
    Array.from({ length: 10 }, () => s2.pickWeighted(items, (x) => x.w)),
  );
});
