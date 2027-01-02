// @ts-check
import { RingDeque } from '../collections/index.js';
import { calculateBackoff } from '../resilience/index.js';
import { ZeroError } from '../result/index.js';

/**
 * Auto-reconnecting WebSocket client with bounded offline queue (`RingDeque`),
 * exponential backoff (`calculateBackoff`), and optional heartbeat timer.
 * Pure WinterCG: uses injected `webSocketFactory` or `globalThis.WebSocket`.
 *
 * @param {{
 *   url: string,
 *   protocols?: string | string[],
 *   webSocketFactory?: (url: string, protocols?: string | string[]) => any,
 *   maxQueue?: number,
 *   backoff?: { baseMs?: number, maxMs?: number, factor?: number, jitter?: number, rng?: () => number },
 *   heartbeatMs?: number,
 *   heartbeatPayload?: string | Uint8Array,
 *   onOpen?: (ev: any) => void,
 *   onMessage?: (ev: any) => void,
 *   onClose?: (ev: any) => void,
 *   onError?: (ev: any) => void,
 *   onStateChange?: (state: 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed') => void
 * }} options
 */
export function createReconnectSocket({
  url,
  protocols,
  webSocketFactory,
  maxQueue = 128,
  backoff = {},
  heartbeatMs = 0,
  heartbeatPayload = '{"type":"ping"}',
  onOpen,
  onMessage,
  onClose,
  onError,
  onStateChange,
}) {
  if (!url || typeof url !== 'string') throw new TypeError('url must be a non-empty string');
  const makeSocket = typeof webSocketFactory === 'function'
    ? webSocketFactory
    : (/** @type {string} */ u, /** @type {string | string[] | undefined} */ p) => new globalThis.WebSocket(u, p);

  /** @type {RingDeque<string | Uint8Array | ArrayBuffer>} */
  const queue = new RingDeque({ maxCapacity: maxQueue, overflow: 'drop-oldest' });
  /** @type {any} */
  let ws = null;
  /** @type {'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed'} */
  let state = 'idle';
  let manualClose = false;
  let attempts = 0;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let reconnectTimer;
  /** @type {ReturnType<typeof setInterval> | undefined} */
  let heartbeatTimer;

  /** @param {'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed'} next */
  function setState(next) {
    if (state === next) return;
    state = next;
    onStateChange?.(next);
  }

  function clearTimers() {
    if (reconnectTimer !== undefined) { clearTimeout(reconnectTimer); reconnectTimer = undefined; }
    if (heartbeatTimer !== undefined) { clearInterval(heartbeatTimer); heartbeatTimer = undefined; }
  }

  function flushQueue() {
    while (ws && ws.readyState === 1 && !queue.isEmpty) {
      const msg = queue.shift();
      if (msg !== undefined) ws.send(msg);
    }
  }

  function startHeartbeat() {
    if (heartbeatTimer !== undefined) clearInterval(heartbeatTimer);
    if (heartbeatMs > 0) {
      heartbeatTimer = setInterval(() => {
        if (ws && ws.readyState === 1) ws.send(heartbeatPayload);
      }, heartbeatMs);
    }
  }

  function connect() {
    if (state === 'connecting' || state === 'open') return;
    manualClose = false;
    clearTimers();
    setState(attempts > 0 ? 'reconnecting' : 'connecting');
    const socket = makeSocket(url, protocols);
    ws = socket;

    const handleOpen = (/** @type {any} */ ev) => {
      if (ws !== socket) return;
      attempts = 0;
      setState('open');
      flushQueue();
      startHeartbeat();
      onOpen?.(ev);
    };
    const handleMessage = (/** @type {any} */ ev) => {
      if (ws !== socket) return;
      onMessage?.(ev);
    };
    const handleError = (/** @type {any} */ ev) => {
      if (ws !== socket) return;
      onError?.(ev);
    };
    const handleClose = (/** @type {any} */ ev) => {
      if (ws !== socket) return;
      if (heartbeatTimer !== undefined) { clearInterval(heartbeatTimer); heartbeatTimer = undefined; }
      ws = null;
      onClose?.(ev);
      if (manualClose) {
        setState('closed');
        return;
      }
      attempts += 1;
      const delay = calculateBackoff(attempts, backoff);
      setState('reconnecting');
      reconnectTimer = setTimeout(() => {
        reconnectTimer = undefined;
        if (!manualClose) connect();
      }, delay);
    };

    if (typeof socket.addEventListener === 'function') {
      socket.addEventListener('open', handleOpen);
      socket.addEventListener('message', handleMessage);
      socket.addEventListener('error', handleError);
      socket.addEventListener('close', handleClose);
    } else {
      socket.onopen = handleOpen;
      socket.onmessage = handleMessage;
      socket.onerror = handleError;
      socket.onclose = handleClose;
    }
  }

  return {
    connect,
    /** @param {string | Uint8Array | ArrayBuffer} data */
    send(data) {
      if (ws && ws.readyState === 1) {
        ws.send(data);
        return true;
      }
      if (maxQueue > 0) queue.push(data);
      return false;
    },
    /** @param {number} [code] @param {string} [reason] */
    close(code = 1000, reason = '') {
      manualClose = true;
      clearTimers();
      const socket = ws;
      ws = null;
      if (socket) {
        try { socket.close(code, reason); } catch { /* ignore */ }
      }
      setState('closed');
    },
    get state() { return state; },
    get queued() { return queue.size; },
    get attempts() { return attempts; },
  };
}

/**
 * Bidirectional request/response & notification RPC peer over WebSocket, WebWorker,
 * `MessagePort`, `BroadcastChannel`, or any `{ send, onMessage }` transport.
 *
 * @param {{ send?: (msg: any) => void, postMessage?: (msg: any) => void, onMessage?: (cb: (msg: any) => void) => (() => void) | void, addEventListener?: Function, removeEventListener?: Function }} transport
 * @param {{ timeoutMs?: number, onError?: (err: unknown) => void }} [options]
 */
export function createRpcPeer(transport, { timeoutMs = 15_000, onError } = {}) {
  if (!transport || typeof transport !== 'object') throw new TypeError('transport object is required');
  const sendRaw = typeof transport.send === 'function'
    ? (/** @type {any} */ m) => transport.send?.(m)
    : typeof transport.postMessage === 'function'
      ? (/** @type {any} */ m) => transport.postMessage?.(m)
      : null;
  if (!sendRaw) throw new TypeError('transport must implement send() or postMessage()');

  /** @type {Map<string, (params: any) => any>} */
  const handlers = new Map();
  /** @type {Map<number, { resolve: (v: any) => void, reject: (e: any) => void, timer: ReturnType<typeof setTimeout> | undefined, cleanup: () => void }>} */
  const pending = new Map();
  let nextId = 1;
  let disposed = false;

  /** @param {any} raw */
  async function onIncoming(raw) {
    const msg = raw && typeof raw === 'object' && 'data' in raw && typeof transport.postMessage === 'function' ? raw.data : raw;
    if (!msg || typeof msg !== 'object') return;

    // Response
    if (msg.type === 'rpc_res' && typeof msg.id === 'number') {
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      entry.cleanup();
      if (msg.ok) entry.resolve(msg.result);
      else entry.reject(new ZeroError(msg.error?.code ?? 'rpc.error', msg.error?.message ?? 'RPC call failed', { detail: msg.error?.detail ?? null }));
      return;
    }

    // Request or notification
    if (msg.type === 'rpc_req' && typeof msg.method === 'string') {
      const fn = handlers.get(msg.method);
      const hasId = typeof msg.id === 'number';
      if (!fn) {
        if (hasId) {
          sendRaw({ type: 'rpc_res', id: msg.id, ok: false, error: { code: 'rpc.method_not_found', message: `Unknown RPC method: ${msg.method}` } });
        }
        return;
      }
      try {
        const result = await fn(msg.params);
        if (hasId && !disposed) sendRaw({ type: 'rpc_res', id: msg.id, ok: true, result });
      } catch (/** @type {any} */ err) {
        onError?.(err);
        if (hasId && !disposed) {
          sendRaw({
            type: 'rpc_res',
            id: msg.id,
            ok: false,
            error: {
              code: typeof err?.code === 'string' ? err.code : 'rpc.internal',
              message: err instanceof Error ? err.message : String(err),
            },
          });
        }
      }
    }
  }

  /** @type {(() => void) | null} */
  let unsubscribe = null;
  if (typeof transport.onMessage === 'function') {
    const maybeOff = transport.onMessage(onIncoming);
    if (typeof maybeOff === 'function') unsubscribe = maybeOff;
  } else if (typeof transport.addEventListener === 'function') {
    transport.addEventListener('message', onIncoming);
    unsubscribe = () => transport.removeEventListener?.('message', onIncoming);
  } else {
    throw new TypeError('transport must implement onMessage() or addEventListener()');
  }

  return {
    /** @param {string} method @param {(params: any) => any} handler */
    handle(method, handler) {
      if (typeof handler !== 'function') throw new TypeError('RPC handler must be a function');
      handlers.set(method, handler);
      return this;
    },
    /** @param {string} method */
    unhandle(method) {
      return handlers.delete(method);
    },
    /**
     * @param {string} method
     * @param {unknown} [params]
     * @param {{ timeoutMs?: number, signal?: AbortSignal }} [opts]
     * @returns {Promise<any>}
     */
    call(method, params, opts = {}) {
      if (disposed) return Promise.reject(new ZeroError('rpc.disposed', 'RPC peer is disposed'));
      const signal = opts.signal;
      if (signal?.aborted) return Promise.reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
      const id = nextId++;
      const limit = opts.timeoutMs ?? timeoutMs;
      return new Promise((resolve, reject) => {
        /** @type {(() => void) | undefined} */
        let onAbort;
        const cleanup = () => {
          if (timer !== undefined) clearTimeout(timer);
          if (onAbort) signal?.removeEventListener('abort', onAbort);
        };
        /** @type {ReturnType<typeof setTimeout> | undefined} */
        const timer = Number.isFinite(limit) && limit > 0
          ? setTimeout(() => {
              if (!pending.delete(id)) return;
              cleanup();
              reject(new ZeroError('rpc.timeout', `RPC call "${method}" timed out`, { status: 504 }));
            }, limit)
          : undefined;
        if (signal) {
          onAbort = () => {
            if (!pending.delete(id)) return;
            cleanup();
            reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
          };
          signal.addEventListener('abort', onAbort, { once: true });
        }
        pending.set(id, { resolve, reject, timer, cleanup });
        try {
          sendRaw({ type: 'rpc_req', id, method, params });
        } catch (err) {
          pending.delete(id);
          cleanup();
          reject(err);
        }
      });
    },
    /** @param {string} method @param {unknown} [params] */
    notify(method, params) {
      if (disposed) return;
      sendRaw({ type: 'rpc_req', method, params });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribe?.();
      unsubscribe = null;
      const err = new ZeroError('rpc.disposed', 'RPC peer was disposed');
      for (const entry of pending.values()) {
        entry.cleanup();
        entry.reject(err);
      }
      pending.clear();
    },
    get pendingCount() { return pending.size; },
  };
}
