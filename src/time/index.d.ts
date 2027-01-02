export interface ParsedCron {
  minutes: Set<number>;
  hours: Set<number>;
  doms: Set<number>;
  months: Set<number>;
  dows: Set<number>;
  domWild: boolean;
  dowWild: boolean;
}
export interface FakeClock {
  now(): number;
  advance(ms: number): number;
  set(ms: number): number;
  iso(): string;
}
export function parseDuration(input: string | number): number;
export function formatDuration(ms: number, options?: { long?: boolean; maxParts?: number }): string;
export function parseCron(expr: string): ParsedCron;
export function matchesCron(cronOrExpr: ParsedCron | string, dateOrMs: Date | number): boolean;
export function nextCronDate(cronOrExpr: ParsedCron | string, from?: Date | number, options?: { maxYears?: number }): Date | null;
export function createFakeClock(initialMs?: number): FakeClock;
export function startOfDayUtc(dateOrMs: Date | number): number;
export function addDaysUtc(dateOrMs: Date | number, days: number): number;
export function diffDaysUtc(a: Date | number, b: Date | number): number;
export function formatIsoDate(dateOrMs: Date | number): string;
