export type ColumnType = 'i32' | 'u32' | 'f32' | 'f64' | 'string' | 'any';
export type ColumnSchema = Record<string, ColumnType>;
export type Column = Int32Array | Uint32Array | Float32Array | Float64Array | unknown[];
export type ColumnMap = Record<string, Column>;

export interface VirtualWindowOptions {
  scrollTop: number;
  rowHeight: number;
  viewportHeight: number;
  overscan?: number;
}

export interface VirtualWindow {
  start: number;
  end: number;
  offsetTop: number;
  totalHeight: number;
  slice: Int32Array | null;
}

export interface ColumnTable {
  append(row: Record<string, unknown>): number;
  appendBatch(rows: Iterable<Record<string, unknown>>): number;
  getRow(index: number): Record<string, unknown>;
  setCell(rowIndex: number, colName: string, value: unknown): void;
  getColumn(colName: string): Column;
  clear(): void;
  readonly rowCount: number;
  readonly capacity: number;
  readonly columns: ColumnMap;
  filterIndices(predicate: (rowIndex: number, columns: ColumnMap) => boolean, indices?: Int32Array): Int32Array;
  sortIndices(colName: string, options?: { desc?: boolean; indices?: Int32Array }): Int32Array;
  virtualWindow(totalOrIndices: number | Int32Array, options: VirtualWindowOptions): VirtualWindow;
}

export function createColumnTable(schema: ColumnSchema, initialCapacity?: number): ColumnTable;
