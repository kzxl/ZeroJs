import type { ZeroWireFrame } from '../wire/index.js';

export interface SseEvent {
  event: string;
  data: string;
  id: string | null;
  retry: number | null;
}
export function lineSplitTransform(options?: { maxLineLength?: number }): TransformStream<Uint8Array | string, string>;
export function sseParseStream(): TransformStream<Uint8Array | string, SseEvent>;
export function ndjsonParseStream(options?: { ignoreEmpty?: boolean; maxLineLength?: number }): TransformStream<Uint8Array | string, unknown>;
export function ndjsonStringifyStream(): TransformStream<unknown, string>;
export function zeroWireDecodeStream(options?: { maxBufferBytes?: number }): TransformStream<Uint8Array, ZeroWireFrame>;
export function byteLimitTransform(maxBytes: number): TransformStream<Uint8Array, Uint8Array>;
export function collectStreamBytes(readable: ReadableStream<Uint8Array>, options?: { maxBytes?: number }): Promise<Uint8Array>;
