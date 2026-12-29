export interface SpatialHashOptions { cellSize?: number; maxEntities?: number; tableSize?: number; }
export interface SpatialHash {
  insert(id: number, x: number, y: number, radius?: number): void;
  update(id: number, x: number, y: number, radius?: number): boolean;
  remove(id: number): boolean;
  queryRadius(cx: number, cy: number, radius: number, out?: number[]): number[];
  queryRect(minX: number, minY: number, maxX: number, maxY: number, out?: number[]): number[];
  nearest(cx: number, cy: number, maxRadius?: number): { id: number; dist2: number } | null;
  clear(): void;
  readonly count: number;
}
export interface Rect { x: number; y: number; width: number; height: number; }
export interface Quadtree {
  insert(id: number, x: number, y: number): boolean;
  queryRect(rect: Rect, out?: number[]): number[];
  queryRadius(cx: number, cy: number, radius: number, out?: number[]): number[];
  clear(): void;
  readonly count: number;
}
export function createSpatialHash(options?: SpatialHashOptions): SpatialHash;
export function createQuadtree(options: { x: number; y: number; width: number; height: number; maxPerNode?: number; maxDepth?: number }): Quadtree;
