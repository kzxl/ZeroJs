export type Patch = { op: 'replace'; value: unknown } | { op: 'object'; set: Record<string, Patch>; del: string[] };
export declare function encodeSnapshot(value: unknown): Uint8Array;
export declare function decodeSnapshot(bytes: Uint8Array): unknown;
export declare function diffState(prev: unknown, next: unknown): Patch | null;
export declare function applyPatch(base: unknown, patch: Patch | null): unknown;
export declare function encodePatch(patch: Patch | null): Uint8Array;
export declare function decodePatch(bytes: Uint8Array): unknown;
