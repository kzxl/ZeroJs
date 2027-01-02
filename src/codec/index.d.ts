export type Patch = { op: 'replace'; value: unknown } | { op: 'object'; set: Record<string, Patch>; del: string[] };
export interface DecodeSnapshotOptions { maxDepth?: number; maxStrings?: number; maxElements?: number }
export declare function encodeSnapshot(value: unknown): Uint8Array;
export declare function decodeSnapshot(bytes: Uint8Array, options?: DecodeSnapshotOptions): unknown;
export declare function diffState(prev: unknown, next: unknown): Patch | null;
export declare function applyPatch(base: unknown, patch: Patch | null): unknown;
export declare function encodePatch(patch: Patch | null): Uint8Array;
export declare function decodePatch(bytes: Uint8Array): Patch | null;
export type BinaryInput = Uint8Array | ArrayBuffer | ArrayBufferView | string;
export declare const BINARY_ENVELOPE_HEADER_SIZE: 18;
export declare const BINARY_ENVELOPE_FLAG_GZIP: 1;
export declare function gzipBytes(input: Uint8Array): Promise<Uint8Array>;
export declare function gunzipBytes(input: Uint8Array, options?: { maxBytes?: number }): Promise<Uint8Array>;
export declare function isBinaryEnvelope(input: BinaryInput, magic: string | Uint8Array): boolean;
export interface EncodeBinaryEnvelopeOptions { magic: string | Uint8Array; version?: number; schemaVersion?: number; compress?: boolean; minCompressBytes?: number }
export interface DecodeBinaryEnvelopeOptions { magic: string | Uint8Array; maxVersion?: number; maxRawBytes?: number }
export interface DecodedBinaryEnvelope { version: number; schemaVersion: number; flags: number; compressed: boolean; rawLength: number; crc32: number; payload: Uint8Array }
export declare function encodeBinaryEnvelope(payload: BinaryInput, options: EncodeBinaryEnvelopeOptions): Promise<Uint8Array>;
export declare function decodeBinaryEnvelope(input: BinaryInput, options: DecodeBinaryEnvelopeOptions): Promise<DecodedBinaryEnvelope>;
