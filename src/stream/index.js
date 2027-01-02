// @ts-check
import { ZeroError } from '../result/index.js';
import { streamSync } from '../wire/index.js';

/** @typedef {{ event: string, data: string, id: string | null, retry: number | null }} SseEvent */
/** @typedef {import('../wire/index.js').ZeroWireFrame} ZeroWireFrame */

/** @param {Uint8Array | string} chunk @param {TextDecoder} decoder */
function decodeChunk(chunk, decoder) {
  return typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
}

/**
 * Splits a byte or string stream into lines, handling `\n`, `\r\n`, and chunk-split UTF-8 sequences.
 * @param {{ maxLineLength?: number }} [options]
 * @returns {TransformStream<Uint8Array | string, string>}
 */
export function lineSplitTransform({ maxLineLength = 1_048_576 } = {}) {
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  return new TransformStream({
    transform(chunk, controller) {
      buffer += decodeChunk(chunk, decoder);
      let start = 0;
      for (;;) {
        const nl = buffer.indexOf('\n', start);
        if (nl < 0) break;
        const end = nl > start && buffer.charCodeAt(nl - 1) === 13 ? nl - 1 : nl;
        const line = buffer.slice(start, end);
        if (line.length > maxLineLength) {
          controller.error(new ZeroError('stream.limit', 'Line exceeds maxLineLength', { status: 413 }));
          return;
        }
        controller.enqueue(line);
        start = nl + 1;
      }
      buffer = buffer.slice(start);
      if (buffer.length > maxLineLength) {
        controller.error(new ZeroError('stream.limit', 'Line exceeds maxLineLength', { status: 413 }));
      }
    },
    flush(controller) {
      buffer += decoder.decode();
      if (buffer.length > 0) {
        const line = buffer.endsWith('\r') ? buffer.slice(0, -1) : buffer;
        controller.enqueue(line);
      }
      buffer = '';
    },
  });
}

/**
 * WHATWG Server-Sent Events (SSE) client parser transform.
 * @returns {TransformStream<Uint8Array | string, SseEvent>}
 */
export function sseParseStream() {
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let eventName = 'message';
  /** @type {string[]} */
  let dataLines = [];
  /** @type {string | null} */
  let lastId = null;
  /** @type {number | null} */
  let retryMs = null;

  /** @param {TransformStreamDefaultController<SseEvent>} controller */
  function dispatch(controller) {
    if (dataLines.length === 0) {
      eventName = 'message';
      retryMs = null;
      return;
    }
    controller.enqueue({
      event: eventName,
      data: dataLines.join('\n'),
      id: lastId,
      retry: retryMs,
    });
    eventName = 'message';
    dataLines = [];
    retryMs = null;
  }

  /** @param {string} line @param {TransformStreamDefaultController<SseEvent>} controller */
  function handleLine(line, controller) {
    if (line === '') {
      dispatch(controller);
      return;
    }
    if (line.startsWith(':')) return;
    const colon = line.indexOf(':');
    const field = colon < 0 ? line : line.slice(0, colon);
    let value = colon < 0 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') eventName = value || 'message';
    else if (field === 'data') dataLines.push(value);
    else if (field === 'id') {
      if (!value.includes('\0')) lastId = value;
    } else if (field === 'retry') {
      if (/^\d+$/.test(value)) retryMs = Number(value);
    }
  }

  return new TransformStream({
    transform(chunk, controller) {
      buffer += decodeChunk(chunk, decoder);
      let start = 0;
      for (;;) {
        const nl = buffer.indexOf('\n', start);
        if (nl < 0) break;
        const end = nl > start && buffer.charCodeAt(nl - 1) === 13 ? nl - 1 : nl;
        handleLine(buffer.slice(start, end), controller);
        start = nl + 1;
      }
      buffer = buffer.slice(start);
    },
    flush(controller) {
      buffer += decoder.decode();
      if (buffer.length > 0) {
        const line = buffer.endsWith('\r') ? buffer.slice(0, -1) : buffer;
        handleLine(line, controller);
      }
      dispatch(controller);
    },
  });
}

/**
 * Parses a newline-delimited JSON (NDJSON) stream into values.
 * @param {{ ignoreEmpty?: boolean, maxLineLength?: number }} [options]
 * @returns {TransformStream<Uint8Array | string, unknown>}
 */
export function ndjsonParseStream({ ignoreEmpty = true, maxLineLength = 1_048_576 } = {}) {
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  /** @param {string} line @param {TransformStreamDefaultController<unknown>} controller */
  function emit(line, controller) {
    if (ignoreEmpty && line.trim() === '') return;
    try {
      controller.enqueue(JSON.parse(line));
    } catch (cause) {
      controller.error(new ZeroError('stream.bad_json', 'Invalid NDJSON line', { status: 400, cause }));
    }
  }

  return new TransformStream({
    transform(chunk, controller) {
      buffer += decodeChunk(chunk, decoder);
      let start = 0;
      for (;;) {
        const nl = buffer.indexOf('\n', start);
        if (nl < 0) break;
        const end = nl > start && buffer.charCodeAt(nl - 1) === 13 ? nl - 1 : nl;
        const line = buffer.slice(start, end);
        if (line.length > maxLineLength) {
          controller.error(new ZeroError('stream.limit', 'NDJSON line exceeds maxLineLength', { status: 413 }));
          return;
        }
        emit(line, controller);
        start = nl + 1;
      }
      buffer = buffer.slice(start);
      if (buffer.length > maxLineLength) {
        controller.error(new ZeroError('stream.limit', 'NDJSON line exceeds maxLineLength', { status: 413 }));
      }
    },
    flush(controller) {
      buffer += decoder.decode();
      if (buffer.length > 0) emit(buffer.endsWith('\r') ? buffer.slice(0, -1) : buffer, controller);
      buffer = '';
    },
  });
}

/**
 * Serializes stream items as NDJSON lines (`<json>\n`).
 * @returns {TransformStream<unknown, string>}
 */
export function ndjsonStringifyStream() {
  return new TransformStream({
    transform(chunk, controller) {
      controller.enqueue(`${JSON.stringify(chunk)}\n`);
    },
  });
}

/**
 * Decodes a noisy or chunk-split byte stream into owned `ZeroWireFrame` objects.
 * @param {{ maxBufferBytes?: number }} [options]
 * @returns {TransformStream<Uint8Array, ZeroWireFrame>}
 */
export function zeroWireDecodeStream({ maxBufferBytes = 65536 } = {}) {
  let pending = new Uint8Array(0);
  return new TransformStream({
    transform(chunk, controller) {
      const merged = new Uint8Array(pending.length + chunk.length);
      merged.set(pending, 0);
      merged.set(chunk, pending.length);
      let offset = 0;
      while (offset < merged.length) {
        const view = offset === 0 ? merged : merged.subarray(offset);
        const res = streamSync(view);
        offset += res.consumed;
        if (res.ok) {
          controller.enqueue({
            seq: res.frame.seq,
            msgId: res.frame.msgId,
            payloadLength: res.frame.payloadLength,
            payload: res.frame.payload.slice(),
          });
        } else {
          break;
        }
      }
      const remain = merged.length - offset;
      if (remain > maxBufferBytes) {
        controller.error(new ZeroError('stream.limit', 'ZeroWire stream buffer exceeds maxBufferBytes', { status: 413 }));
        pending = new Uint8Array(0);
        return;
      }
      pending = remain > 0 ? merged.slice(offset) : new Uint8Array(0);
    },
  });
}

/**
 * Enforces an incremental byte limit over a `Uint8Array` stream.
 * @param {number} maxBytes
 * @returns {TransformStream<Uint8Array, Uint8Array>}
 */
export function byteLimitTransform(maxBytes) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) throw new RangeError('maxBytes must be a safe non-negative integer');
  let total = 0;
  return new TransformStream({
    transform(chunk, controller) {
      total += chunk.byteLength;
      if (total > maxBytes) {
        controller.error(new ZeroError('stream.limit', 'Stream exceeds maxBytes limit', { status: 413 }));
        return;
      }
      controller.enqueue(chunk);
    },
  });
}

/**
 * Reads a `ReadableStream<Uint8Array>` into a single `Uint8Array` with incremental `maxBytes` protection.
 * @param {ReadableStream<Uint8Array>} readable
 * @param {{ maxBytes?: number }} [options]
 * @returns {Promise<Uint8Array>}
 */
export async function collectStreamBytes(readable, { maxBytes = 16 * 1024 * 1024 } = {}) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) throw new RangeError('maxBytes must be a safe non-negative integer');
  const reader = readable.getReader();
  /** @type {Uint8Array[]} */
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new ZeroError('stream.limit', 'Stream exceeds maxBytes limit', { status: 413 });
      }
      chunks.push(value);
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  } finally {
    try { reader.releaseLock(); } catch { /* ignore */ }
  }
}
