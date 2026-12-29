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
