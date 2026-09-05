import assert from 'node:assert/strict';
import test from 'node:test';
import { readEntryAsset } from '../src/lib/entry-request.ts';

const request = (body, headers = {}) => new Request('http://localhost/entry', {
  method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body, duplex: 'half',
});
const rejects = (input, status) => assert.rejects(readEntryAsset(input), error => error.status === status);

test('entry contract accepts supported assets and exactly 512 UTF-8 bytes', async () => {
  for (const asset of ['CREDITS', 'SOL', 'SOL_DEVNET']) {
    const json = JSON.stringify({ asset });
    assert.equal(await readEntryAsset(request(json.padEnd(512), { 'content-type': 'Application/JSON; charset=utf-8' })), asset);
  }
});

test('entry contract rejects malformed media types, UTF-8, JSON and extra fields', async () => {
  await rejects(request('{}', { 'content-type': 'application/json-malicious' }), 415);
  await rejects(request(Uint8Array.from([0xff])), 400);
  for (const body of ['', '{', 'null', '[]', '1', '{}', '{"asset":null}', '{"asset":"USD"}', '{"asset":"CREDITS","userId":"other"}']) {
    await rejects(request(body), 400);
  }
});

test('size limit counts bytes and ignores understated content-length', async () => {
  await rejects(request(' '.repeat(513), { 'content-length': '1' }), 413);
  const multibyte = JSON.stringify({ asset: 'é'.repeat(260) });
  assert.ok(multibyte.length < 512);
  await rejects(request(multibyte), 413);
});

test('oversized chunked stream is cancelled without reading its remainder', async () => {
  let reads = 0, cancelled = false;
  const stream = new ReadableStream({
    pull(controller) { reads++; controller.enqueue(new Uint8Array(256)); },
    cancel() { cancelled = true; },
  }, { highWaterMark: 0 });
  await rejects(request(stream), 413);
  assert.equal(reads, 3);
  assert.equal(cancelled, true);
});

test('oversized declared body is cancelled before the first read', async () => {
  let reads = 0, cancelled = false;
  const stream = new ReadableStream({
    pull() { reads++; }, cancel() { cancelled = true; },
  }, { highWaterMark: 0 });
  await rejects(request(stream, { 'content-length': '513' }), 413);
  assert.equal(reads, 0);
  assert.equal(cancelled, true);
});
