import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, stringifyCsv, parseCsvStream } from '../src/csv/index.js';
import { createTranslator, formatRelativeTime } from '../src/i18n/index.js';

test('csv: RFC 4180 quotes, newlines, BOM, __proto__ safety, formula sanitization, and stream', async () => {
  const input = '\ufeffname,note,__proto__\r\n"An, Nguyen","line1\n""line2""",x\r\n';
  const rows = parseCsv(input, { headers: true });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'An, Nguyen');
  assert.equal(rows[0].note, 'line1\n"line2"');
  assert.equal(Object.hasOwn(rows[0], '__proto__'), true);

  const safe = stringifyCsv([{ a: '=CMD()', b: 'ok,1' }], { bom: true, sanitizeFormula: true, lineEnding: '\n' });
  assert.equal(safe, '\ufeffa,b\n\'=CMD(),"ok,1"');

  const enc = new TextEncoder().encode(input);
  const stream = new ReadableStream({
    start(c) {
      c.enqueue(enc.subarray(0, 12));
      c.enqueue(enc.subarray(12, 30));
      c.enqueue(enc.subarray(30));
      c.close();
    },
  });
  const streamed = [];
  for await (const r of stream.pipeThrough(parseCsvStream({ headers: true }))) streamed.push(r);
  assert.equal(streamed.length, 1);
  assert.equal(streamed[0].name, 'An, Nguyen');
});

test('i18n: interpolation, plural forms, fallback, proto safety, and relative time', () => {
  const tr = createTranslator({
    locale: 'en',
    fallbackLocale: 'en',
    messages: {
      en: {
        greet: 'Hello {name}',
        items: { zero: 'No items', one: '{count} item', other: '{count} items' },
      },
      vi: {
        greet: 'Chào {name}',
      },
    },
  });
  assert.equal(tr.t('greet', { name: 'Phong' }), 'Hello Phong');
  assert.equal(tr.t('items', { count: 0 }), 'No items');
  assert.equal(tr.t('items', { count: 1 }), '1 item');
  assert.equal(tr.t('items', { count: 5 }), '5 items');
  tr.setLocale('vi');
  assert.equal(tr.t('greet', { name: 'Phong' }), 'Chào Phong');
  assert.equal(tr.t('items', { count: 3 }), '3 items'); // fallback
  assert.equal(tr.has('__proto__'), false);
  assert.equal(tr.t('constructor'), 'constructor');

  assert.equal(formatRelativeTime(-120_000, { locale: 'vi' }), '2 phút trước');
  assert.equal(formatRelativeTime(3_600_000, { locale: 'en', short: true }), 'in 1h');
  assert.equal(formatRelativeTime(-1000, { locale: 'vi' }), 'vừa mới đây');
});
