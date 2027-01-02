// @ts-check
import { SingleFlight } from '../async/index.js';
import { retry, withTimeout } from '../resilience/index.js';
import { HttpError } from './server.js';

/** @param {string} baseUrl @param {string} path */
function joinUrl(baseUrl, path) {
  if (!baseUrl) return path;
  return `${baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

/**
 * Races a shared promise against an individual caller's AbortSignal without aborting the shared work.
 * @template T
 * @param {Promise<T>} promise
 * @param {AbortSignal | null | undefined} signal
 * @returns {Promise<T>}
 */
function raceAbort(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (v) => { signal.removeEventListener('abort', onAbort); resolve(v); },
      (e) => { signal.removeEventListener('abort', onAbort); reject(e); },
    );
  });
}

/** @param {{ baseUrl?: string, fetchImpl?: typeof fetch, headers?: HeadersInit | null, timeoutMs?: number, retry?: Record<string, any> | null, breaker?: { execute<T>(fn: () => T | Promise<T>): Promise<T> } | null, dedupeGet?: boolean }} [options] */
export function createJsonClient({ baseUrl = '', fetchImpl = globalThis.fetch, headers = null, timeoutMs = 15000, retry: retryOpts = null, breaker = null, dedupeGet = false } = {}) {
  if (typeof fetchImpl !== 'function') throw new TypeError('fetchImpl must be a function');
  const flights = new SingleFlight();
  const defaultHeaders = new Headers(headers ?? undefined);

  /** @param {string} path @param {Record<string, any>} [options] */
  async function request(path, options = {}) {
    const url = joinUrl(baseUrl, path);
    const method = String(options.method ?? 'GET').toUpperCase();
    const requestHeaders = new Headers(defaultHeaders);
    new Headers(options.headers ?? undefined).forEach((value, key) => requestHeaders.set(key, value));
    let body = options.body;
    const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
    const isBinary = body instanceof ArrayBuffer || ArrayBuffer.isView(body) || (typeof Blob !== 'undefined' && body instanceof Blob);
    if (body !== undefined && body !== null && typeof body !== 'string' && !isForm && !isBinary) {
      body = JSON.stringify(body);
      if (!requestHeaders.has('Content-Type')) requestHeaders.set('Content-Type', 'application/json');
    }
    const { signal, ...init } = options;

    /** @param {AbortSignal | undefined} sharedSignal */
    const run = async (sharedSignal) => {
      /** @param {AbortSignal | undefined} timeoutSignal */
      const fetchAndRead = async (timeoutSignal) => {
        const response = await fetchImpl(url, { ...init, method, headers: requestHeaders, ...(body !== undefined ? { body } : {}), signal: timeoutSignal });
        const raw = response.status === 204 ? '' : await response.text();
        return { response, raw };
      };
      const call = () => withTimeout(fetchAndRead, timeoutMs, { signal: sharedSignal });
      const operation = retryOpts ? () => retry(async () => {
        const result = await call();
        if (result.response.status >= 500) {
          let errorBody = null;
          try { errorBody = result.raw ? JSON.parse(result.raw) : null; } catch { errorBody = result.raw || null; }
          const fields = errorBody && typeof errorBody === 'object' ? errorBody : {};
          throw new HttpError(
            typeof fields.code === 'string' ? fields.code : `http.${result.response.status}`,
            typeof fields.message === 'string' ? fields.message : result.response.statusText || 'HTTP request failed',
            result.response.status,
            fields.detail ?? errorBody,
          );
        }
        return result;
      }, { ...retryOpts, shouldRetry: retryOpts.shouldRetry ?? ((error) => !(error instanceof HttpError) || error.status >= 500), signal: sharedSignal }) : call;
      const { response, raw } = await (breaker ? breaker.execute(operation) : operation());
      let value = null;
      if (raw) {
        try { value = JSON.parse(raw); }
        catch (error) {
          if (!response.ok) throw new HttpError(`http.${response.status}`, response.statusText || 'HTTP request failed', response.status, raw);
          throw error;
        }
      }
      if (!response.ok) {
        const error = value && typeof value === 'object' ? value : {};
        throw new HttpError(
          typeof error.code === 'string' ? error.code : `http.${response.status}`,
          typeof error.message === 'string' ? error.message : response.statusText || 'HTTP request failed',
          response.status,
          error.detail ?? value,
        );
      }
      return value;
    };

    if (dedupeGet && method === 'GET') {
      if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      const sortedHeaders = [...requestHeaders.entries()].sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
      const dedupeKey = JSON.stringify([method, url, sortedHeaders]);
      // Decouple per-caller AbortSignal so one caller aborting does not cancel peers sharing the flight.
      return raceAbort(flights.do(dedupeKey, () => run(undefined)), signal);
    }
    return run(signal);
  }

  return {
    request,
    /** @param {string} path @param {Record<string, any>} [options] */
    get: (path, options) => request(path, { ...options, method: 'GET' }),
    /** @param {string} path @param {unknown} body @param {Record<string, any>} [options] */
    post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
    /** @param {string} path @param {unknown} body @param {Record<string, any>} [options] */
    put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
    /** @param {string} path @param {unknown} body @param {Record<string, any>} [options] */
    patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
    /** @param {string} path @param {Record<string, any>} [options] */
    delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
  };
}
