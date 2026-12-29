export function clamp(value: number, min: number, max: number): number;
export function clampInt(value: number, min: number, max: number): number;
export function assertSafeInt(value: number, label?: string): number;
export function addSafe(a: number, b: number): number;
export function subSafe(a: number, b: number): number;
export function mulSafe(a: number, b: number): number;
export function divFloor(a: number, b: number): number;
/** `round` uses half-away-from-zero, including for negative values. */
export function scalePermille(value: number, permille: number, mode?: 'round' | 'floor' | 'ceil' | 'trunc'): number;
export function toDayIndex360(year: number, month: number, day: number): number;
export function fromDayIndex360(dayIndex: number): { year: number; month: number; day: number };
export function addDays360(date: { year: number; month: number; day: number }, days: number): { year: number; month: number; day: number };
