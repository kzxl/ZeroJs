import test from 'node:test';
import assert from 'node:assert/strict';
import { createMulberry32, createSplitMix64 } from '../src/rng/index.js';

const FACTORIES = [
  ['Mulberry32', () => createMulberry32(0xdecafbad), (r) => r.nextUint32()],
  ['SplitMix64', () => createSplitMix64(0x1234_5678_9abc_def0n), (r) => r.nextUint64()],
];

/** @param {() => any} draw @param {number} n */
function take(draw, n) { return Array.from({ length: n }, draw); }

for (const [name, make, draw] of FACTORIES) {
  test(`${name}: clone() copies exact state without mutating parent`, () => {
    const parent = make();
    take(() => draw(parent), 7);
    const before = parent.getState();
    const child = parent.clone();
    assert.equal(parent.getState(), before);
    assert.equal(child.getState(), before);
    assert.notEqual(child, parent);
    assert.deepEqual(take(() => draw(child), 32), take(() => draw(parent), 32));
    // Independence: advancing the clone does not move the parent and vice versa.
    const c2 = parent.clone();
    const snap = parent.getState();
    take(() => draw(c2), 5);
    assert.equal(parent.getState(), snap);
    assert.equal(typeof c2.clone, 'function');
    assert.equal(typeof c2.fork, 'function');
  });

  test(`${name}: fork(salt) is deterministic and leaves parent untouched`, () => {
    const a = make(); const b = make();
    take(() => draw(a), 3); take(() => draw(b), 3);
    const before = a.getState();
    for (const salt of [0, 1, -1, 2 ** 53 - 1, 0.5, Number.NaN, 'enemy:42', 'Đặng', '', 7n, -7n, 2n ** 70n]) {
      const fa = a.fork(salt); const fb = b.fork(salt);
      assert.equal(a.getState(), before, `parent mutated by fork(${String(salt)})`);
      assert.deepEqual(take(() => draw(fa), 16), take(() => draw(fb), 16), `fork(${String(salt)}) not deterministic`);
    }
    assert.deepEqual(take(() => draw(a.fork()), 8), take(() => draw(a.fork(0)), 8), 'default salt must be 0');
    assert.equal(a.getState(), before);
    // Parent still produces the same stream as its twin.
    assert.deepEqual(take(() => draw(a), 16), take(() => draw(b), 16));
  });

  test(`${name}: different salts and parent states diverge`, () => {
    const parent = make();
    // Note: numeric 1 and 1n intentionally map to the same salt; only distinct salts are listed here.
    const salts = [0, 1, 2, 'a', 'b', 'ab', 'ba', 3n, '1', -1];
    const streams = new Set(salts.map((s) => take(() => draw(parent.fork(s)), 4).join(',')));
    assert.equal(streams.size, salts.length, 'salt collision across distinct salts');
    const parentStream = take(() => draw(parent.clone()), 4).join(',');
    assert.equal(streams.has(parentStream), false, 'fork must not replay the parent stream');
    const early = parent.fork('x');
    draw(parent);
    const late = parent.fork('x');
    assert.notDeepEqual(take(() => draw(early), 4), take(() => draw(late), 4));
    assert.throws(() => parent.fork(/** @type {any} */ ({})), TypeError);
    assert.throws(() => parent.fork(/** @type {any} */ (null)), TypeError);
  });

  test(`${name}: forked child yields well-formed floats and nested forks are stable`, () => {
    const child = make().fork('lvl').fork(3).clone();
    for (let i = 0; i < 1000; i += 1) { const v = child.next(); assert.ok(v >= 0 && v < 1); }
    const x = make().fork('lvl').fork(3); const y = make().fork('lvl').fork(3);
    assert.equal(x.getState(), y.getState());
  });
}
