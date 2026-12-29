export type DType = 'u8' | 'i8' | 'u16' | 'i16' | 'u32' | 'i32' | 'f32' | 'f64';
export type Columns<S extends Record<string, DType>> = { [K in keyof S]: S[K] extends 'u8' ? Uint8Array : S[K] extends 'i8' ? Int8Array : S[K] extends 'u16' ? Uint16Array : S[K] extends 'i16' ? Int16Array : S[K] extends 'u32' ? Uint32Array : S[K] extends 'i32' ? Int32Array : S[K] extends 'f32' ? Float32Array : Float64Array };
export interface SoATable<S extends Record<string, DType>> { readonly columns: Columns<S>; readonly count: number; readonly capacity: number; alloc(): number; free(handle: number): boolean; indexOf(handle: number): number; isAlive(handle: number): boolean; clear(): void }
export function createSoATable<S extends Record<string, DType>>(capacity: number, schema: S): SoATable<S>;
export interface FixedStep { advance(deltaMs: number, onStep: (stepMs: number, stepIndex: number) => void): { steps: number; alpha: number; accumulatorMs: number }; reset(): void }
export function createFixedStep(options?: { stepMs?: number; maxSubSteps?: number; maxDeltaMs?: number }): FixedStep;
export interface Transition { changed: boolean; from: string; to: string; event: string }
export interface StateMachine { readonly state: string; can(event: string): boolean; send(event: string, ctx?: unknown): Transition; onTransition(listener: (transition: Transition) => void): () => void; reset(): void }
export function createStateMachine(options: { initial: string; transitions: Record<string, Record<string, string | ((ctx: any) => string)>> }): StateMachine;
