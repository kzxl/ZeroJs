export type SearchId = string | number;
export type SearchText = string | Array<{ text: string; weight?: number }> | Record<string, string>;
export interface SearchResult { id: SearchId; score: number }
export interface SearchIndex {
  add(id: SearchId, textOrFields: SearchText): void;
  remove(id: SearchId): boolean;
  update(id: SearchId, textOrFields: SearchText): void;
  clear(): void;
  readonly size: number;
  search(query: string, options?: { limit?: number; fuzzyFallback?: boolean }): SearchResult[];
}
export declare function createSearchIndex(options?: { maxDocs?: number; minGram?: number; maxGram?: number }): SearchIndex;
