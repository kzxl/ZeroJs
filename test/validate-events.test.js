import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, safeParse, ValidationError, v } from '../src/validate/index.js';
import { createEventBus, createStore } from '../src/events/index.js';

test('schema builders validate and transform values', () => {
  assert.equal(parse(v.string({ min: 2, max: 4, pattern: /^[a-z]+$/, trim: true }), ' abc '), 'abc');
  assert.equal(parse(v.number({ min: 1, max: 3 }), 2), 2);
  assert.equal(parse(v.number({ finite: false }), Infinity), Infinity);
  assert.equal(parse(v.int({ min: 1, max: 5 }), 4), 4);
  assert.equal(safeParse(v.int(), Number.MAX_SAFE_INTEGER + 1).ok, false);
  assert.equal(parse(v.boolean(), true), true);
  assert.equal(parse(v.literal('x'), 'x'), 'x');
  assert.equal(parse(v.enumOf(['a', 'b']), 'b'), 'b');
  assert.deepEqual(parse(v.array(v.int(), { min: 1, max: 3 }), [1, 2]), [1, 2]);
});

test('objects, records, optional, nullable, union and refine', () => {
  const shape = v.object({ user: v.object({ name: v.string() }), items: v.array(v.object({ price: v.number() })) });
  const input = { user: { name: 'A', extra: 1 }, items: [{ price: 1 }, { price: 'bad' }] };
  const result = safeParse(shape, input);
  assert.equal(result.ok, false);
  assert.equal(result.issues[0].path, 'items[1].price');
  assert.deepEqual(parse(v.object({ a: v.int() }), { a: 2, extra: 9 }), { a: 2 });
  assert.equal(safeParse(v.object({ a: v.int() }, { strict: true }), { a: 2, extra: 9 }).ok, false);
  assert.deepEqual(parse(v.record(v.int()), { one: 1, two: 2 }), { one: 1, two: 2 });
  assert.equal(safeParse(v.record(v.int()), { bad: 'x' }).issues[0].path, 'bad');
  assert.equal(parse(v.optional(v.string()), undefined), undefined);
  assert.equal(parse(v.optional(v.string(), 'default'), undefined), 'default');
  assert.equal(parse(v.nullable(v.string()), null), null);
  assert.equal(parse(v.union([v.string(), v.int()]), 3), 3);
  assert.equal(parse(v.refine(v.int(), n => n > 0, 'must be positive', 'positive'), 2), 2);
  assert.equal(safeParse(v.refine(v.int(), n => n > 0, 'must be positive', 'positive'), -1).issues[0].code, 'positive');
});

test('parse throws ValidationError and root issue path is empty', () => {
  const result = safeParse(v.string(), 3);
  assert.equal(result.ok, false); assert.equal(result.issues[0].path, '');
  assert.throws(() => parse(v.string(), 3), error => error instanceof ValidationError && error.name === 'ValidationError' && error.code === 'validate.failed');
});

test('coercion, factories, transforms and structured validators', () => {
  assert.deepEqual(parse(v.optional(v.array(v.int()), () => []), undefined), []);
  assert.equal(parse(v.coerce.boolean(), 'false'), false);
  assert.equal(parse(v.coerce.number(), '12.5'), 12.5);
  assert.equal(parse(v.transform(v.int(), n => String(n)), 4), '4');
  assert.deepEqual(parse(v.tuple([v.string(), v.int()]), ['x', 2]), ['x', 2]);
  assert.equal(parse(v.uuid(), '550e8400-e29b-41d4-a716-446655440000'), '550e8400-e29b-41d4-a716-446655440000');
  assert.equal(parse(v.email(), 'a@example.com'), 'a@example.com');
  assert.equal(parse(v.isoDate(), '2024-02-29'), '2024-02-29');
  assert.equal(safeParse(v.isoDate(), '2026-02-30').ok, false);
  const variant = v.discriminatedUnion('kind', { a: v.object({ kind: v.literal('a'), value: v.int() }) });
  assert.deepEqual(parse(variant, { kind: 'a', value: 3 }), { kind: 'a', value: 3 });
});

test('event bus snapshots handlers and supports lifecycle methods', () => {
  const bus = createEventBus(); const calls = []; let removeSelf; let addLater = false;
  removeSelf = bus.on('x', () => { calls.push('self'); removeSelf(); if (!addLater) { addLater = true; bus.on('x', () => calls.push('late')); } });
  const second = () => calls.push('second'); bus.on('x', second);
  assert.equal(bus.emit('x', null), 2); assert.deepEqual(calls, ['self', 'second']);
  assert.equal(bus.emit('x', null), 2); assert.deepEqual(calls.slice(2), ['second', 'late']);
  const once = () => calls.push('once'); bus.once('y', once); assert.equal(bus.listenerCount('y'), 1); bus.emit('y', 0); bus.emit('y', 0); assert.equal(calls.filter(x => x === 'once').length, 1);
  bus.on('z', second); bus.off('z', second); assert.equal(bus.listenerCount('z'), 0);
  bus.clear('x'); assert.equal(bus.listenerCount('x'), 0); bus.clear(); assert.equal(bus.listenerCount('y'), 0);
});

test('store deduplicates Object.is values and selects derived changes', () => {
  const store = createStore({ n: 0, label: 'a' }); let notifications = 0; const selected = [];
  store.subscribe(() => notifications++);
  store.select(state => state.n, (next, previous) => selected.push([next, previous]));
  const same = store.get(); assert.equal(store.set(same), same); assert.equal(notifications, 0);
  store.set(state => ({ ...state, label: 'b' })); assert.equal(notifications, 1); assert.deepEqual(selected, []);
  store.set(state => ({ ...state, n: state.n + 1 })); assert.equal(notifications, 2); assert.deepEqual(selected, [[1, 0]]);
});
