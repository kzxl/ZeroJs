export interface ParseCsvOptions {
  delimiter?: string;
  headers?: boolean;
  skipEmptyLines?: boolean;
  trim?: boolean;
}
export interface StringifyCsvOptions {
  delimiter?: string;
  headers?: readonly string[];
  bom?: boolean;
  lineEnding?: string;
  sanitizeFormula?: boolean;
}
export function parseCsv(text: string, options: ParseCsvOptions & { headers: true }): Record<string, string>[];
export function parseCsv(text: string, options?: ParseCsvOptions & { headers?: false }): string[][];
export function parseCsv(text: string, options?: ParseCsvOptions): string[][] | Record<string, string>[];
export function stringifyCsv(rows: readonly (readonly unknown[] | Record<string, unknown>)[], options?: StringifyCsvOptions): string;
export function parseCsvStream(options?: ParseCsvOptions): TransformStream<Uint8Array | string, string[] | Record<string, string>>;
