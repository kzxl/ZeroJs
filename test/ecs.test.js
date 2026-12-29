import test from 'node:test';
import assert from 'node:assert/strict';
import { createSoATable, createFixedStep, createStateMachine } from '../src/ecs/index.js';

test('SoA table allocates, swaps dense rows and rejects stale handles', () => {
  const table = createSoATable(3, { x: 'u32', y: 'f32' });
  const a = table.alloc(), b = table.alloc(); table.columns.x[table.indexOf(a)] = 7; table.columns.x[table.indexOf(b)] = 9;
  assert.equal(table.free(a), true); assert.equal(table.indexOf(a), -1); assert.equal(table.columns.x[0], 9);
  assert.equal(table.count, 1); assert.equal(table.free(a), false);
});

test('fixed step clamps and caps callbacks; state machine transitions and unsubscribes', () => {
  const clock = createFixedStep({ stepMs: 10, maxSubSteps: 2 }); const steps = [];
  assert.deepEqual(clock.advance(35, (dt, i) => steps.push([dt, i])), { steps: 2, alpha: 0, accumulatorMs: 0 });
  const machine = createStateMachine({ initial: 'idle', transitions: { idle: { go: 'run' } } });
  let count = 0; const off = machine.onTransition(() => count++); assert.equal(machine.send('go').to, 'run'); off(); machine.reset(); assert.equal(count, 1);
});
