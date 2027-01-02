export interface Noise2D {
  simplex(x: number, y: number): number;
  perlin(x: number, y: number): number;
  value(x: number, y: number): number;
}
export function createNoise2D(seed?: number): Noise2D;
export function fbm2D(
  noiseFn: (x: number, y: number) => number,
  x: number,
  y: number,
  options?: { octaves?: number; lacunarity?: number; gain?: number },
): number;
export interface WorleyResult {
  f1: number;
  f2: number;
  edge: number;
  cellId: number;
}
export function worley2D(
  x: number,
  y: number,
  options?: { seed?: number; metric?: 'euclidean' | 'manhattan' | 'chebyshev' },
): WorleyResult;
export function poissonDisk2D(options: {
  width: number;
  height: number;
  minDist: number;
  maxAttempts?: number;
  seed?: number;
  maxPoints?: number;
}): Array<{ x: number; y: number }>;
