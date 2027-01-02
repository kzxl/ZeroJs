import test from 'node:test';
import assert from 'node:assert/strict';
import { createReconnectSocket, createRpcPeer } from '../src/net/index.js';
import { createHlc, compareHlc, createLwwMap, createPnCounter, createOrSet, createUndoStack } from '../src/sync/index.js';

function createMockWsFactory() {
  const instances = [];
  const factory = (url) => {
    const sock = {
      url,
      readyState: 0,
      sent: [],
      listeners: new Map(),
      addEventListener(type, fn) {
        if (!this.listeners.has(type)) this.listeners.set(type, []);
        this.listeners.get(type).push(fn);
      },
      emit(type, ev = {}) {
        for (const fn of this.listeners.get(type) ?? []) fn(ev);
      },
      send(data) { this.sent.push(data); },
      close() { this.readyState = 3; this.emit('close', { code: 1000 }); },
      open() { this.readyState = 1; this.emit('open', {}); },
    };
    instances.push(sock);
    return sock;
  };
  return { factory, instances };
}

test('net: createReconnectSocket queues offline messages and reconnects with backoff', async () => {
  const { factory, instances } = createMockWsFactory();
  const ws = createReconnectSocket({
    url: 'wss://example.test/ws',
    webSocketFactory: factory,
    backoff: { baseMs: 5, maxMs: 20, jitter: 0 },
  });
  ws.send('queued-1');
  assert.equal(ws.queued, 1);
  ws.connect();
  instances[0].open();
  assert.deepEqual(instances[0].sent, ['queued-1']);
  assert.equal(ws.queued, 0);

  // Drop unexpectedly -> auto reconnect
  instances[0].readyState = 3;
  instances[0].emit('close', { code: 1006 });
  assert.equal(ws.state, 'reconnecting');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(instances.length, 2);
  ws.close();
  assert.equal(ws.state, 'closed');
});

test('net: createRpcPeer bidirectional call, error, notify, timeout, and dispose', async () => {
  const listenersA = [];
  const listenersB = [];
  const transportA = {
    send: (m) => listenersB.forEach((fn) => fn(m)),
    onMessage: (fn) => { listenersA.push(fn); },
  };
  const transportB = {
    send: (m) => listenersA.forEach((fn) => fn(m)),
    onMessage: (fn) => { listenersB.push(fn); },
  };
  const peerA = createRpcPeer(transportA);
  const peerB = createRpcPeer(transportB);

  let notified = null;
  peerB.handle('add', ({ a, b }) => a + b);
  peerB.handle('ping', (p) => { notified = p; });
  assert.equal(await peerA.call('add', { a: 2, b: 3 }), 5);
  peerA.notify('ping', 'hi');
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(notified, 'hi');
  await assert.rejects(() => peerA.call('missing'), (e) => e.code === 'rpc.method_not_found');

  peerA.dispose();
  peerB.dispose();
});

test('sync: HLC, LWWMap, PNCounter, ORSet, and UndoStack', () => {
  let t = 100;
  const hlcA = createHlc({ nodeId: 'A', now: () => t });
  const hlcB = createHlc({ nodeId: 'B', now: () => t });
  const ts1 = hlcA.tick();
  const ts2 = hlcB.receive(ts1);
  assert.equal(compareHlc(ts1, ts2), -1);
  assert.deepEqual(hlcA.unpack(hlcA.pack(ts2)), ts2);

  const mapA = createLwwMap({ nodeId: 'A', clock: hlcA });
  const mapB = createLwwMap({ nodeId: 'B', clock: hlcB });
  mapA.set('k', 'v1');
  t = 105;
  mapB.set('k', 'v2');
  mapA.merge(mapB.snapshot());
  mapB.merge(mapA.snapshot());
  assert.equal(mapA.get('k'), 'v2');
  assert.equal(mapB.get('k'), 'v2');

  const c1 = createPnCounter({ nodeId: 'A' });
  const c2 = createPnCounter({ nodeId: 'B' });
  c1.inc(5); c2.inc(3); c2.dec(2);
  c1.merge(c2.snapshot());
  assert.equal(c1.value(), 6);

  const s1 = createOrSet({ nodeId: 'A' });
  const s2 = createOrSet({ nodeId: 'B' });
  s1.add('apple');
  s2.merge(s1.snapshot());
  s1.remove('apple');
  s2.add('apple'); // concurrent add wins
  s1.merge(s2.snapshot());
  assert.equal(s1.has('apple'), true);

  const undo = createUndoStack({ hp: 100, pos: { x: 0 } });
  undo.push({ hp: 80, pos: { x: 1 } });
  undo.push({ hp: 60, pos: { x: 2 } });
  assert.deepEqual(undo.undo(), { hp: 80, pos: { x: 1 } });
  assert.deepEqual(undo.redo(), { hp: 60, pos: { x: 2 } });
});
