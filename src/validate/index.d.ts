export interface Schema<T> { readonly _parse: (input: unknown, path: string) => { ok: true; value: T } | { ok: false; issues: ValidationIssue[] } }
export type Infer<S> = S extends Schema<infer T> ? T : never;
type OptionalShapeKeys<S extends Record<string, Schema<unknown>>> = { [K in keyof S]: undefined extends Infer<S[K]> ? K : never }[keyof S];
type RequiredShapeKeys<S extends Record<string, Schema<unknown>>> = Exclude<keyof S, OptionalShapeKeys<S>>;
type InferObject<S extends Record<string, Schema<unknown>>> = { [K in RequiredShapeKeys<S>]: Infer<S[K]> } & { [K in OptionalShapeKeys<S>]?: Infer<S[K]> };
export interface ValidationIssue { path: string; code: string; message: string }
export type ParseResult<T> = { ok: true; value: T; issues: null } | { ok: false; value: null; issues: ValidationIssue[] };
export class ValidationError extends Error { readonly name: 'ValidationError'; readonly code: 'validate.failed'; readonly issues: ValidationIssue[]; constructor(issues: ValidationIssue[]) }
export const v: {
  string(options?: { min?: number; max?: number; pattern?: RegExp; trim?: boolean }): Schema<string>;
  number(options?: { min?: number; max?: number; finite?: boolean }): Schema<number>;
  int(options?: { min?: number; max?: number }): Schema<number>;
  boolean(): Schema<boolean>;
  literal<const T>(expected: T): Schema<T>;
  enumOf<const T extends readonly unknown[]>(values: T): Schema<T[number]>;
  array<S extends Schema<unknown>>(item: S, options?: { min?: number; max?: number }): Schema<Infer<S>[]>;
  object<const S extends Record<string, Schema<unknown>>>(shape: S, options?: { strict?: boolean }): Schema<InferObject<S>>;
  record<S extends Schema<unknown>>(value: S): Schema<Record<string, Infer<S>>>;
  optional<S extends Schema<unknown>>(schema: S): Schema<Infer<S> | undefined>;
  optional<S extends Schema<unknown>, D>(schema: S, defaultValue: D | (() => D)): Schema<Infer<S> | D>;
  nullable<S extends Schema<unknown>>(schema: S): Schema<Infer<S> | null>;
  union<const S extends readonly Schema<unknown>[]>(schemas: S): Schema<Infer<S[number]>>;
  refine<S extends Schema<unknown>>(schema: S, predicate: (value: Infer<S>) => boolean, message: string, code?: string): Schema<Infer<S>>;
  coerce: { string(options?: { min?: number; max?: number; pattern?: RegExp; trim?: boolean }): Schema<string>; number(options?: { min?: number; max?: number; finite?: boolean }): Schema<number>; int(options?: { min?: number; max?: number }): Schema<number>; boolean(): Schema<boolean> };
  transform<S extends Schema<unknown>, T>(schema: S, mapper: (value: Infer<S>) => T): Schema<T>;
  tuple<const S extends readonly Schema<unknown>[]>(schemas: S): Schema<{ -readonly [K in keyof S]: Infer<S[K]> }>;
  discriminatedUnion<K extends string, M extends Record<PropertyKey, Schema<unknown>>>(key: K, variantsMap: M): Schema<Infer<M[keyof M]>>;
  uuid(): Schema<string>; email(): Schema<string>; isoDate(): Schema<string>;
};
export function safeParse<S extends Schema<unknown>>(schema: S, input: unknown): ParseResult<Infer<S>>;
export function parse<S extends Schema<unknown>>(schema: S, input: unknown): Infer<S>;
