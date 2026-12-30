export interface WeightedEntry<T> {
  value: T;
  weight: number;
}
export interface RandomSource<TState> {
  nextUint32(): number;
  next(): number;
  nextInt(min: number, max: number): number;
  pick<T>(arr: readonly T[] | null | undefined): T | null;
  chance(probability: number): boolean;
  pickWeighted<T>(entries: readonly WeightedEntry<T>[]): T;
  pickWeighted<T>(entries: readonly T[], weightOf: (entry: T) => number): T;
  shuffleInPlace<T>(arr: T[]): T[];
  getState(): TState;
  setState(state: TState): void;
}
export interface SplitMix64 extends RandomSource<string> { nextUint64(): bigint; setState(state: string | bigint): void }
export function createMulberry32(seed: number): RandomSource<number>;
export function createSplitMix64(seed: number | bigint | string): SplitMix64;
