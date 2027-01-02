import test from 'node:test';
import assert from 'node:assert/strict';
import {
  lineSplitTransform,
  sseParseStream,
  ndjsonParseStream,
  ndjsonStringifyStream,
  zeroWireDecodeStream,
  byteLimitTransform,
  collectStreamBytes,
} from '../src/stream/index.js';
import { encode } from '../src/wire/index.js';
import {
  parseDuration,
  formatDuration,
  parseCron,
  matchesCron,
  nextCronDate,
  createFakeClock,
  startOfDayUtc,
  addDaysUtc,
  diffDaysUtc,
  formatIsoDate,
} from '../src/time/index.js';

function streamFromChunks(chunks) {
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(c);
      controller.close();
    },
  });
}

async function drain(readable) {
  const out = [];
  for await (const item of readable) out.push(item);
  return out;
}

test('stream: lineSplitTransform handles chunk-split UTF-8', async () => {
  const bytes = new TextEncoder().encode('Hà Nội\r\nĐà Nẵng\nHuế');
  const mid = 3; // split inside UTF-8 multibyte character
  const lines = await drain(streamFromChunks([bytes.subarray(0, mid), bytes.subarray(mid)]).pipeThrough(lineSplitTransform()));
  assert.deepEqual(lines, ['Hà Nội', 'Đà Nẵng', 'Huế']);
});

test('stream: sseParseStream parses comments, events, multi-line data, id, and retry', async () => {
  const raw = ': keepalive\nevent: tick\nid: 42\nretry: 1000\ndata: line1\ndata: line2\n\ndata: hello\n\n';
  const enc = new TextEncoder().encode(raw);
  const events = await drain(streamFromChunks([enc.subarray(0, 19), enc.subarray(19)]).pipeThrough(sseParseStream()));
  assert.deepEqual(events, [
    { event: 'tick', data: 'line1\nline2', id: '42', retry: 1000 },
    { event: 'message', data: 'hello', id: '42', retry: null },
  ]);
});

test('stream: ndjson stringify/parse round-trip and zeroWireDecodeStream', async () => {
  const items = [{ a: 1 }, { b: 'việt' }];
  const parsed = await drain(streamFromChunks(items).pipeThrough(ndjsonStringifyStream()).pipeThrough(ndjsonParseStream()));
  assert.deepEqual(parsed, items);

  const f1 = encode({ seq: 1, msgId: 10, payload: new Uint8Array([1, 2, 3]) });
  const f2 = encode({ seq: 2, msgId: 11, payload: new Uint8Array([4, 5]) });
  const noisy = new Uint8Array(2 + f1.length + 1 + f2.length);
  noisy.set([0x99, 0xaa], 0);
  noisy.set(f1, 2);
  noisy.set([0x00], 2 + f1.length);
  noisy.set(f2, 3 + f1.length);

  const frames = await drain(streamFromChunks([noisy.subarray(0, 7), noisy.subarray(7)]).pipeThrough(zeroWireDecodeStream()));
  assert.equal(frames.length, 2);
  assert.equal(frames[0].msgId, 10);
  assert.deepEqual([...frames[1].payload], [4, 5]);
});

test('stream: byteLimitTransform and collectStreamBytes enforce limits', async () => {
  await assert.rejects(
    () => drain(streamFromChunks([new Uint8Array(4), new Uint8Array(4)]).pipeThrough(byteLimitTransform(6))),
    (e) => e.code === 'stream.limit',
  );
  await assert.rejects(
    () => collectStreamBytes(streamFromChunks([new Uint8Array(4), new Uint8Array(4)]), { maxBytes: 6 }),
    (e) => e.code === 'stream.limit',
  );
  const all = await collectStreamBytes(streamFromChunks([new Uint8Array([1, 2]), new Uint8Array([3])]), { maxBytes: 5 });
  assert.deepEqual([...all], [1, 2, 3]);
});

test('time: duration parse/format, cron matching/next, fake clock, and UTC helpers', () => {
  assert.equal(parseDuration('1h 30m 500ms'), 5_400_500);
  assert.equal(parseDuration('-2m'), -120_000);
  assert.equal(formatDuration(5_400_000), '1h 30m');
  assert.equal(formatDuration(3_660_000, { long: true }), '1 hour 1 minute');

  const cron = parseCron('0 9 29 2 *');
  assert.equal(matchesCron(cron, Date.UTC(2028, 1, 29, 9, 0)), true);
  assert.equal(matchesCron(cron, Date.UTC(2028, 1, 29, 9, 1)), false);
  const next = nextCronDate(cron, Date.UTC(2027, 0, 1, 0, 0));
  assert.equal(next?.toISOString(), '2028-02-29T09:00:00.000Z');
  assert.equal(matchesCron('*/15 * * * 7', Date.UTC(2027, 0, 3, 12, 30)), true); // Sunday = 7

  const clock = createFakeClock(1000);
  clock.advance(500);
  assert.equal(clock.now(), 1500);
  assert.equal(clock.iso(), '1970-01-01T00:00:01.500Z');

  const d1 = Date.UTC(2027, 0, 2, 15, 30);
  const d2 = addDaysUtc(d1, 5);
  assert.equal(startOfDayUtc(d1), Date.UTC(2027, 0, 2));
  assert.equal(diffDaysUtc(d1, d2), 5);
  assert.equal(formatIsoDate(d2), '2027-01-07');
});
