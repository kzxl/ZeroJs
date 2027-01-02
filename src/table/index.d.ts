export type ColumnType = 'i32' | 'u32' | 'f32' | 'f64' | 'string' | 'any';
export type ColumnSchema = Record<string, ColumnType>;
export type ColumnTypeMap = {
  i32: Int32Array;
  u32: Uint32Array;
  f32: Float32Array;
  f64: Float64Array;
  string: string[];
  any: unknown[];
};
export type ColumnValueMap = {
  i32: number;
  u32: number;
  f32: number;
  f64: number;
  string: string;
  any: unknown;
};
export type Column = Int32Array | Uint32Array | Float32Array | Float64Array | unknown[];
export type ColumnMap = Record<string, Column>;
export type ColumnsFor<S extends ColumnSchema> = { [K in keyof S]: ColumnTypeMap[S[K]] };
export type RowFor<S extends ColumnSchema> = { [K in keyof S]: ColumnValueMap[S[K]] };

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

export interface ColumnTable<S extends ColumnSchema = ColumnSchema> {
  append(row: RowFor<S>): number;
  appendBatch(rows: Iterable<RowFor<S>>): number;
  getRow(index: number): RowFor<S>;
  setCell<K extends keyof S & string>(rowIndex: number, colName: K, value: ColumnValueMap[S[K]]): void;
  getColumn<K extends keyof S & string>(colName: K): ColumnTypeMap[S[K]];
  clear(): void;
  readonly rowCount: number;
  readonly capacity: number;
  readonly columns: ColumnsFor<S>;
  filterIndices(predicate: (rowIndex: number, columns: ColumnsFor<S>) => boolean, indices?: Int32Array): Int32Array;
  sortIndices(colName: keyof S & string, options?: { desc?: boolean; indices?: Int32Array }): Int32Array;
  virtualWindow(totalOrIndices: number | Int32Array, options: VirtualWindowOptions): VirtualWindow;
}

export function createColumnTable<const S extends ColumnSchema>(schema: S, initialCapacity?: number): ColumnTable<S>;
