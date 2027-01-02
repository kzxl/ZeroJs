/** FNV-1a 32-bit hash of UTF-8 text or bytes, returned as an unsigned number. */
export declare function fnv1a32(input: Uint8Array | string): number;
/** FNV-1a 64-bit hash of UTF-8 text or bytes, returned as an unsigned bigint. */
export declare function fnv1a64(input: Uint8Array | string): bigint;
/** FNV-1a 64-bit hash as 16 lowercase hexadecimal characters. */
export declare function fnv1a64Hex(input: Uint8Array | string): string;
/**
 * Canonical JSON. Bigints are encoded as JSON strings `"__bigint__:<decimal>"`.
 * Undefined object properties are omitted; undefined array entries become null.
 */
export declare function stableStringify(value: unknown): string;
/** Hashes canonical JSON as a 16-character lowercase FNV-1a 64-bit hex string. */
export declare function hashCanonical(value: unknown): string;
export interface Fnv32Hasher { update(input: Uint8Array | string): this; digest(): number; digestHex(): string; reset(): this }
export interface Fnv64Hasher { update(input: Uint8Array | string): this; digest(): bigint; digestHex(): string; reset(): this }
export declare function createFnv1a32(): Fnv32Hasher;
export declare function createFnv1a64(): Fnv64Hasher;
export declare function hashCanonical32(value: unknown): number;
export declare const CRC32_TABLE: Uint32Array;
export type HashBytesInput = Uint8Array | ArrayBuffer | ArrayBufferView | string;
/** Updates a finalized/public IEEE CRC-32 value. Start with 0; successive chunks match crc32(concatenated chunks). */
export declare function updateCrc32(crc: number, input: HashBytesInput): number;
export declare function crc32(input: HashBytesInput): number;
export declare function crc32Hex(input: HashBytesInput): string;
export interface Crc32Hasher { update(input: HashBytesInput): this; digest(): number; digestHex(): string; reset(): this }
export declare function createCrc32(): Crc32Hasher;
/** Computes a SHA-256 digest using Web Crypto (`globalThis.crypto.subtle`). */
export declare function sha256(input: HashBytesInput): Promise<Uint8Array>;
/** Computes a lowercase hex SHA-256 digest using Web Crypto (`globalThis.crypto.subtle`). */
export declare function sha256Hex(input: HashBytesInput): Promise<string>;
