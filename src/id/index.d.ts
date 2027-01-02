export interface IdRandomOptions {
  now?: () => number;
  random?: (length: number) => Uint8Array;
}
export function uuidV7(options?: IdRandomOptions): string;
export function parseUuidV7(id: string): { timestampMs: number; version: 7; bytes: Uint8Array };
export function ulid(options?: IdRandomOptions): string;
export function decodeUlidTime(id: string): number;
export interface SnowflakeOptions {
  workerId?: number;
  datacenterId?: number;
  epoch?: number;
  now?: () => number;
}
export interface ParsedSnowflake {
  timestampMs: number;
  datacenterId: number;
  workerId: number;
  sequence: number;
}
export interface SnowflakeGenerator {
  next(): bigint;
  nextString(): string;
  parse(id: bigint | string): ParsedSnowflake;
}
export function createSnowflake(options?: SnowflakeOptions): SnowflakeGenerator;
export function nanoid(size?: number, alphabet?: string, options?: { random?: (length: number) => Uint8Array }): string;
