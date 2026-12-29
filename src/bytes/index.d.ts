export declare function toHex(bytes: Uint8Array): string;
export declare function randomBytes(length: number): Uint8Array;
export declare function randomHex(byteLength?: number): string;
export declare function randomUint32(): number;
export declare function randomId(length?: number): string;
export declare function fromHex(hex: string): Uint8Array;
export declare function toBase64Url(bytes: Uint8Array): string;
export declare function fromBase64Url(value: string): Uint8Array;
export declare function equalBytes(a: Uint8Array, b: Uint8Array): boolean;
export declare function concatBytes(...chunks: Uint8Array[]): Uint8Array;
export declare function writeVarUint(value: number, dst: Uint8Array, offset?: number): number;
export declare function readVarUint(src: Uint8Array, offset?: number): { value: number; bytesRead: number };

export declare class ByteWriter {
  constructor(initialCapacityOrBuffer?: number | Uint8Array, options?: { growable?: boolean });
  writeU8(value: number): this;
  writeU16LE(value: number): this;
  writeU32LE(value: number): this;
  writeI32LE(value: number): this;
  writeF64LE(value: number): this;
  writeVarUint(value: number): this;
  writeBytes(bytes: Uint8Array): this;
  writeUtf8(str: string): this;
  toUint8Array(): Uint8Array;
  view(): Uint8Array;
  reset(): this;
  readonly length: number;
}

export declare class ByteReader {
  constructor(bytes: Uint8Array, offset?: number, length?: number);
  readU8(): number;
  readU16LE(): number;
  readU32LE(): number;
  readI32LE(): number;
  readF64LE(): number;
  readVarUint(): number;
  readBytesView(len: number): Uint8Array;
  readBytes(len: number): Uint8Array;
  readUtf8(): string;
  skip(len: number): this;
  readonly offset: number;
  readonly remaining: number;
}
