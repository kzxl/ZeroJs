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
export type ForkSalt = string | number | bigint;
export interface Mulberry32 extends RandomSource<number> {
  /** Independent copy starting at the identical internal state. Does not mutate the parent. */
  clone(): Mulberry32;
  /** Deterministic independent child derived from current state + salt (default `0`). Does not mutate the parent. */
  fork(salt?: ForkSalt): Mulberry32;
}
export interface SplitMix64 extends RandomSource<string> {
  nextUint64(): bigint;
  setState(state: string | bigint): void;
  /** Independent copy starting at the identical internal state. Does not mutate the parent. */
  clone(): SplitMix64;
  /** Deterministic independent child derived from current state + salt (default `0`). Does not mutate the parent. */
  fork(salt?: ForkSalt): SplitMix64;
}
export function createMulberry32(seed: number): Mulberry32;
export function createSplitMix64(seed: number | bigint | string): SplitMix64;
