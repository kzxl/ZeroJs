export declare function stripDiacritics(str: string): string;
export declare function slugify(str: string, options?: { separator?: string; maxLength?: number }): string;
export declare function formatInt(value: number, options?: { sep?: string; sign?: boolean }): string;
export interface FormatIntSafeOptions { sep?: string; sign?: boolean; fallback?: string }
export declare function formatIntSafe(value: unknown, options?: FormatIntSafeOptions): string;
export interface FormatCompactOptions {
  decimals?: number;
  sign?: boolean;
  decimalSep?: string;
  units?: readonly string[];
  fallback?: string;
}
export declare function formatCompact(value: unknown, options?: FormatCompactOptions): string;
export declare function normalizeSearch(str: unknown): string;
export declare function formatBytes(bytes: number, options?: { decimals?: number }): string;
export declare function fuzzyScore(query: string, target: string): number;
export declare function escapeHtml(str: string): string;
export declare function truncate(str: string, maxLength: number, ellipsis?: string): string;
