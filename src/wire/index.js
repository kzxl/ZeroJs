// @ts-check

export const SOF0 = 0xAA;
export const SOF1 = 0x55;
export const HEADER_SIZE = 6;
export const CRC_SIZE = 2;
export const MAX_PAYLOAD = 256;
export const MIN_FRAME_SIZE = HEADER_SIZE + CRC_SIZE;
export const MAX_FRAME_SIZE = HEADER_SIZE + MAX_PAYLOAD + CRC_SIZE;

/** @typedef {'wire.incomplete' | 'wire.corrupted' | 'wire.payload_too_large' | 'wire.buffer_too_small'} ZeroWireErrorCode */

export class ZeroWireError extends Error {
  /** @param {ZeroWireErrorCode} code @param {string} message */
  constructor(code, message) {
    super(message);
    this.name = 'ZeroWireError';
    this.code = code;
  }
}

/** @type {Uint16Array} */
export const CRC16_TABLE = (() => {
  const table = new Uint16Array(256);
  for (let i = 0; i < 256; i += 1) {
    let crc = i << 8;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    table[i] = crc;
  }
  return table;
})();

/** @param {Uint8Array} data @param {number} offset @param {number} length */
function assertSliceBounds(data, offset, length) {
  if (!Number.isInteger(offset) || !Number.isInteger(length) || offset < 0 || length < 0 || offset > data.length || length > data.length - offset) {
    throw new RangeError('Invalid buffer offset or length');
  }
}

/** @param {number} crc @param {Uint8Array} data @param {number} [offset] @param {number} [length] @returns {number} */
export function updateCrc16(crc, data, offset = 0, length = data.length - offset) {
  assertSliceBounds(data, offset, length);
  let value = crc & 0xFFFF;
  const end = offset + length;
  for (let i = offset; i < end; i += 1) value = ((value << 8) ^ CRC16_TABLE[((value >>> 8) ^ data[i]) & 0xFF]) & 0xFFFF;
  return value;
}

/** @param {Uint8Array} data @param {number} [offset] @param {number} [length] @returns {number} */
export function crc16(data, offset = 0, length = data.length - offset) {
  assertSliceBounds(data, offset, length);
  return length === 0 ? 0 : updateCrc16(0xFFFF, data, offset, length);
}

/** @param {number} payloadLength @returns {number} */
export function encodedSize(payloadLength) {
  return HEADER_SIZE + payloadLength + CRC_SIZE;
}

/** @typedef {{ seq: number, msgId: number, payload: Uint8Array }} ZeroWireInputFrame */
/** @typedef {{ seq: number, msgId: number, payloadLength: number, payload: Uint8Array }} ZeroWireFrame */

/** @param {ZeroWireInputFrame} frame @param {Uint8Array} dst @param {number} [offset] @returns {number} */
export function encodeInto(frame, dst, offset = 0) {
  const payloadLength = frame.payload.length;
  if (payloadLength > MAX_PAYLOAD) throw new ZeroWireError('wire.payload_too_large', 'ZeroWire payload exceeds 256 bytes');
  const size = encodedSize(payloadLength);
  if (offset < 0 || dst.length - offset < size) throw new ZeroWireError('wire.buffer_too_small', 'Destination buffer is too small');
  dst[offset] = SOF0;
  dst[offset + 1] = SOF1;
  dst[offset + 2] = frame.seq & 0xFF;
  dst[offset + 3] = frame.msgId & 0xFF;
  dst[offset + 4] = payloadLength & 0xFF;
  dst[offset + 5] = (payloadLength >>> 8) & 0xFF;
  dst.set(frame.payload, offset + HEADER_SIZE);
  const crcOffset = offset + HEADER_SIZE + payloadLength;
  const checksum = updateCrc16(0xFFFF, dst, offset, HEADER_SIZE + payloadLength);
  dst[crcOffset] = checksum & 0xFF;
  dst[crcOffset + 1] = checksum >>> 8;
  return size;
}

/** @param {ZeroWireInputFrame} frame @returns {Uint8Array} */
export function encode(frame) {
  if (frame.payload.length > MAX_PAYLOAD) throw new ZeroWireError('wire.payload_too_large', 'ZeroWire payload exceeds 256 bytes');
  const raw = new Uint8Array(encodedSize(frame.payload.length));
  encodeInto(frame, raw);
  return raw;
}

/** @param {Uint8Array} raw @param {ZeroWireFrame} outFrame @param {Uint8Array | null} [payloadBuf] @param {number} [offset] @param {number} [length] @returns {number} */
export function decodeInto(raw, outFrame, payloadBuf = null, offset = 0, length = raw.length - offset) {
  assertSliceBounds(raw, offset, length);
  if (length < HEADER_SIZE) throw new ZeroWireError('wire.incomplete', 'Incomplete ZeroWire header');
  if (raw[offset] !== SOF0 || raw[offset + 1] !== SOF1) throw new ZeroWireError('wire.corrupted', 'Invalid ZeroWire start marker');
  const payloadLength = raw[offset + 4] | (raw[offset + 5] << 8);
  if (payloadLength > MAX_PAYLOAD) throw new ZeroWireError('wire.payload_too_large', 'ZeroWire payload exceeds 256 bytes');
  const size = encodedSize(payloadLength);
  if (length < size) throw new ZeroWireError('wire.incomplete', 'Incomplete ZeroWire frame');
  if (payloadBuf !== null && payloadBuf.length < payloadLength) throw new ZeroWireError('wire.buffer_too_small', 'Payload buffer is too small');
  const crcOffset = offset + HEADER_SIZE + payloadLength;
  const expected = raw[crcOffset] | (raw[crcOffset + 1] << 8);
  if (updateCrc16(0xFFFF, raw, offset, HEADER_SIZE + payloadLength) !== expected) throw new ZeroWireError('wire.corrupted', 'ZeroWire CRC mismatch');
  const payloadStart = offset + HEADER_SIZE;
  outFrame.seq = raw[offset + 2];
  outFrame.msgId = raw[offset + 3];
  outFrame.payloadLength = payloadLength;
  if (payloadBuf === null) outFrame.payload = raw.subarray(payloadStart, payloadStart + payloadLength);
  else {
    payloadBuf.set(raw.subarray(payloadStart, payloadStart + payloadLength), 0);
    outFrame.payload = payloadBuf.subarray(0, payloadLength);
  }
  return size;
}

/** @param {Uint8Array} raw @param {number} [offset] @param {number} [length] @returns {ZeroWireFrame} */
export function decode(raw, offset = 0, length = raw.length - offset) {
  const frame = { seq: 0, msgId: 0, payloadLength: 0, payload: new Uint8Array(0) };
  decodeInto(raw, frame, null, offset, length);
  frame.payload = frame.payload.slice();
  return frame;
}

/** @typedef {{ ok: true, frame: ZeroWireFrame, consumed: number } | { ok: false, code: 'wire.incomplete', consumed: number }} ZeroWireStreamResult */

/** @param {Uint8Array} stream @param {ZeroWireFrame | null} [outFrame] @param {Uint8Array | null} [payloadBuf] @returns {ZeroWireStreamResult} */
export function streamSync(stream, outFrame = null, payloadBuf = null) {
  let i = 0;
  /** @type {ZeroWireFrame | null} */
  let scratch = outFrame;
  while (i + 1 < stream.length) {
    if (stream[i] !== SOF0 || stream[i + 1] !== SOF1) { i += 1; continue; }
    const remaining = stream.length - i;
    if (remaining < HEADER_SIZE) return { ok: false, code: 'wire.incomplete', consumed: i };
    const payloadLength = stream[i + 4] | (stream[i + 5] << 8);
    if (payloadLength > MAX_PAYLOAD) { i += 1; continue; }
    const size = encodedSize(payloadLength);
    if (remaining < size) return { ok: false, code: 'wire.incomplete', consumed: i };
    if (scratch === null) scratch = { seq: 0, msgId: 0, payloadLength: 0, payload: new Uint8Array(0) };
    try {
      decodeInto(stream, scratch, payloadBuf, i, remaining);
      return { ok: true, frame: scratch, consumed: i + size };
    } catch (error) {
      if (!(error instanceof ZeroWireError) || error.code !== 'wire.corrupted') throw error;
      i += 1;
    }
  }
  return { ok: false, code: 'wire.incomplete', consumed: stream.length > 0 ? stream.length - 1 : 0 };
}
