import test from 'node:test';
import assert from 'node:assert/strict';
import { createColumnTable } from '../src/table/index.js';

test('column table grows, batches rows, reads and updates cells', () => {
  const table = createColumnTable({ id: 'i32', name: 'string', value: 'f64' }, 1);
  assert.equal(table.append({ id: 1, name: 'one', value: 1.5 }), 0);
  assert.equal(table.append({ id: 2, name: 'two', value: 2.5 }), 1);
  assert.equal(table.capacity, 2);
  assert.equal(table.appendBatch([{ id: 3, name: 'three', value: 3.5 }, { id: 4, name: 'four', value: 4.5 }]), 4);
  assert.deepEqual(table.getRow(2), { id: 3, name: 'three', value: 3.5 });
  table.setCell(2, 'name', 'THREE');
  assert.equal(table.getRow(2).name, 'THREE');
});

test('filterIndices chains without materializing rows', () => {
  const table = createColumnTable({ score: 'i32', tag: 'string' });
  table.appendBatch([{ score: 4, tag: 'a' }, { score: 9, tag: 'b' }, { score: 7, tag: 'a' }]);
  const first = table.filterIndices((i, columns) => columns.score[i] >= 7);
  assert.deepEqual([...table.filterIndices((i, columns) => columns.tag[i] === 'a', first)], [2]);
});

test('sortIndices is stable by original row index for numeric and string keys', () => {
  const table = createColumnTable({ n: 'i32', s: 'string' });
  table.appendBatch([{ n: 2, s: 'b' }, { n: 1, s: 'a' }, { n: 2, s: 'a' }, { n: 1, s: 'b' }]);
  assert.deepEqual([...table.sortIndices('n')], [1, 3, 0, 2]);
  assert.deepEqual([...table.sortIndices('n', { desc: true })], [0, 2, 1, 3]);
  assert.deepEqual([...table.sortIndices('s')], [1, 2, 0, 3]);
  assert.deepEqual([...table.sortIndices('s', { desc: true })], [0, 3, 1, 2]);
});

test('clear releases object slots and resets row count', () => {
  const table = createColumnTable({ data: 'any', label: 'string' });
  table.appendBatch([{ data: { retained: true }, label: 'x' }, { data: ['y'], label: 'y' }]);
  const data = table.getColumn('data');
  table.clear();
  assert.equal(table.rowCount, 0);
  assert.equal(data[0], undefined);
  assert.equal(data[1], undefined);
  assert.deepEqual(table.virtualWindow(0, { scrollTop: 0, rowHeight: 20, viewportHeight: 40 }), {
    start: 0, end: 0, offsetTop: 0, totalHeight: 0, slice: null
  });
});

test('virtualWindow handles top, middle, bottom and index slices', () => {
  const table = createColumnTable({ id: 'i32' });
  table.appendBatch(Array.from({ length: 10 }, (_, id) => ({ id })));
  assert.deepEqual(table.virtualWindow(10, { scrollTop: 0, rowHeight: 10, viewportHeight: 20 }), {
    start: 0, end: 6, offsetTop: 0, totalHeight: 100, slice: null
  });
  assert.deepEqual(table.virtualWindow(10, { scrollTop: 50, rowHeight: 10, viewportHeight: 20, overscan: 1 }), {
    start: 4, end: 8, offsetTop: 40, totalHeight: 100, slice: null
  });
  assert.deepEqual(table.virtualWindow(10, { scrollTop: 1000, rowHeight: 10, viewportHeight: 20, overscan: 1 }), {
    start: 7, end: 10, offsetTop: 70, totalHeight: 100, slice: null
  });
  const indices = Int32Array.from([9, 8, 7, 6]);
  const window = table.virtualWindow(indices, { scrollTop: 10, rowHeight: 10, viewportHeight: 20, overscan: 0 });
  assert.deepEqual([window.start, window.end, window.offsetTop, window.totalHeight, [...window.slice]], [1, 3, 10, 40, [8, 7]]);
});

