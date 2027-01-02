export type SocketState = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';
export interface ReconnectSocketOptions {
  url: string;
  protocols?: string | string[];
  webSocketFactory?: (url: string, protocols?: string | string[]) => any;
  maxQueue?: number;
  backoff?: { baseMs?: number; maxMs?: number; factor?: number; jitter?: number; rng?: () => number };
  heartbeatMs?: number;
  heartbeatPayload?: string | Uint8Array;
  onOpen?: (ev: any) => void;
  onMessage?: (ev: any) => void;
  onClose?: (ev: any) => void;
  onError?: (ev: any) => void;
  onStateChange?: (state: SocketState) => void;
}
export interface ReconnectSocket {
  connect(): void;
  send(data: string | Uint8Array | ArrayBuffer): boolean;
  close(code?: number, reason?: string): void;
  readonly state: SocketState;
  readonly queued: number;
  readonly attempts: number;
}
export function createReconnectSocket(options: ReconnectSocketOptions): ReconnectSocket;

export interface RpcTransport {
  send?: (msg: any) => void;
  postMessage?: (msg: any) => void;
  onMessage?: (cb: (msg: any) => void) => (() => void) | void;
  addEventListener?: Function;
  removeEventListener?: Function;
}
export interface RpcPeer {
  handle(method: string, handler: (params: any) => any): this;
  unhandle(method: string): boolean;
  call<T = unknown>(method: string, params?: unknown, opts?: { timeoutMs?: number; signal?: AbortSignal }): Promise<T>;
  notify(method: string, params?: unknown): void;
  dispose(): void;
  readonly pendingCount: number;
}
export function createRpcPeer(transport: RpcTransport, options?: { timeoutMs?: number; onError?: (err: unknown) => void }): RpcPeer;
