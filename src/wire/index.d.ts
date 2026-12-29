export declare const SOF0: 0xAA;
export declare const SOF1: 0x55;
export declare const HEADER_SIZE: 6;
export declare const CRC_SIZE: 2;
export declare const MAX_PAYLOAD: 256;
export declare const MIN_FRAME_SIZE: 8;
export declare const MAX_FRAME_SIZE: 264;

export type ZeroWireErrorCode =
  | 'wire.incomplete'
  | 'wire.corrupted'
  | 'wire.payload_too_large'
  | 'wire.buffer_too_small';

export declare class ZeroWireError extends Error {
  readonly code: ZeroWireErrorCode;
  constructor(code: ZeroWireErrorCode, message: string);
}

export declare const CRC16_TABLE: Uint16Array;

export interface ZeroWireInputFrame {
  seq: number;
  msgId: number;
  payload: Uint8Array;
}

export interface ZeroWireFrame extends ZeroWireInputFrame {
  payloadLength: number;
}

export declare function updateCrc16(
  crc: number,
  data: Uint8Array,
  offset?: number,
  length?: number,
): number;
export declare function crc16(data: Uint8Array, offset?: number, length?: number): number;
export declare function encodedSize(payloadLength: number): number;
export declare function encodeInto(frame: ZeroWireInputFrame, dst: Uint8Array, offset?: number): number;
export declare function encode(frame: ZeroWireInputFrame): Uint8Array;
export declare function decodeInto(
  raw: Uint8Array,
  outFrame: ZeroWireFrame,
  payloadBuf?: Uint8Array | null,
  offset?: number,
  length?: number,
): number;
export declare function decode(raw: Uint8Array, offset?: number, length?: number): ZeroWireFrame;

export type ZeroWireStreamResult =
  | { ok: true; frame: ZeroWireFrame; consumed: number }
  | { ok: false; code: 'wire.incomplete'; consumed: number };
export declare function streamSync(
  stream: Uint8Array,
  outFrame?: ZeroWireFrame | null,
  payloadBuf?: Uint8Array | null,
): ZeroWireStreamResult;
