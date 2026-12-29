// @ts-check

const TYPES = Object.freeze({ u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, u32: Uint32Array, i32: Int32Array, f32: Float32Array, f64: Float64Array });

/** @param {number} capacity @param {Record<string, keyof typeof TYPES>} schema */
export function createSoATable(capacity, schema) {
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 65535) throw new RangeError('capacity must be 1..65535');
  const columns = {};
  for (const [name, dtype] of Object.entries(schema)) { const Ctor = TYPES[dtype]; if (!Ctor) throw new RangeError(`Invalid dtype: ${dtype}`); columns[name] = new Ctor(capacity); }
  const sparse = new Int32Array(capacity); sparse.fill(-1); const generations = new Uint16Array(capacity); const denseSlots = new Uint16Array(capacity); const freeSlots = new Uint16Array(capacity); for (let i = 0; i < capacity; i++) freeSlots[i] = capacity - 1 - i; let freeCount = capacity, count = 0;
  const unpack = handle => ({ slot: handle & 0xffff, gen: handle >>> 16 });
  return { columns,
    get count() { return count; }, get capacity() { return capacity; },
    alloc() { if (!freeCount) throw new RangeError('Table is full'); const slot = freeSlots[--freeCount]; const dense = count++; denseSlots[dense] = slot; sparse[slot] = dense; return ((generations[slot] << 16) | slot) >>> 0; },
    indexOf(handle) { if (!Number.isInteger(handle) || handle < 0 || handle > 0xffffffff) return -1; const { slot, gen } = unpack(handle); if (slot >= capacity || generations[slot] !== gen) return -1; return sparse[slot]; },
    isAlive(handle) { return this.indexOf(handle) !== -1; },
    free(handle) { const row = this.indexOf(handle); if (row < 0) return false; const slot = handle & 0xffff, lastRow = --count, lastSlot = denseSlots[lastRow]; if (row !== lastRow) { for (const column of Object.values(columns)) column[row] = column[lastRow]; denseSlots[row] = lastSlot; sparse[lastSlot] = row; } sparse[slot] = -1; generations[slot] = (generations[slot] + 1) & 0xffff; freeSlots[freeCount++] = slot; return true; },
    clear() { for (let i = 0; i < count; i++) { const slot = denseSlots[i]; sparse[slot] = -1; generations[slot] = (generations[slot] + 1) & 0xffff; freeSlots[freeCount++] = slot; } count = 0; }
  };
}

export function createFixedStep({ stepMs = 1000 / 60, maxSubSteps = 5, maxDeltaMs = 250 } = {}) {
  let accumulatorMs = 0, stepIndex = 0;
  return { advance(deltaMs, onStep) { const clamped = Math.max(0, Math.min(deltaMs, maxDeltaMs)); accumulatorMs += clamped; let steps = 0; while (accumulatorMs >= stepMs && steps < maxSubSteps) { onStep(stepMs, stepIndex++); accumulatorMs -= stepMs; steps++; } if (clamped < deltaMs || (steps === maxSubSteps && accumulatorMs >= stepMs)) accumulatorMs = 0; return { steps, alpha: accumulatorMs / stepMs, accumulatorMs }; }, reset() { accumulatorMs = 0; stepIndex = 0; } };
}

export function createStateMachine({ initial, transitions }) {
  let current = initial; const listeners = new Set();
  return { get state() { return current; }, can(event) { return Object.hasOwn(transitions[current] ?? {}, event); }, send(event, ctx) { const from = current, rule = transitions[current]?.[event]; if (rule === undefined) return { changed: false, from, to: from, event }; const to = typeof rule === 'function' ? rule(ctx) : rule; current = to; const result = { changed: from !== to, from, to, event }; for (const listener of [...listeners]) listener(result); return result; }, onTransition(listener) { listeners.add(listener); return () => listeners.delete(listener); }, reset() { current = initial; } };
}
