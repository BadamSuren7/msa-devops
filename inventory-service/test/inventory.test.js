import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, FEATURES } from '../src/app.js';

let server, base;
before(async () => {
  server = createApp({ version: 'v1', build: 'test', pod: 'test-pod', delayMs: 0, quiet: true });
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('GET /health -> 200', async () => {
  const r = await fetch(`${base}/health`);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).status, 'ok');
});

test('GET /stock/:sku -> нөөц ба хувилбар буцаана', async () => {
  const r = await fetch(`${base}/stock/SKU-1001`);
  assert.equal(r.status, 200);
  const b = await r.json();
  assert.equal(b.sku, 'SKU-1001');
  assert.equal(b.version, 'v1');
  assert.equal(b.build, 'test');
  assert.ok(b.available >= 0);
});

test('нөөцгүй бараа available = 0', async () => {
  const b = await (await fetch(`${base}/stock/SKU-1004`)).json();
  assert.equal(b.available, 0);
});

test('үл мэдэгдэх SKU -> 404', async () => {
  const r = await fetch(`${base}/stock/NOPE`);
  assert.equal(r.status, 404);
  assert.equal((await r.json()).error, 'UNKNOWN_SKU');
});

test('v2 онцлог: warehouse талбар (FEATURES.warehouseInfo)', async () => {
  const b = await (await fetch(`${base}/stock/SKU-1001`)).json();
  if (FEATURES.warehouseInfo) {
    assert.equal(b.warehouse, 'ULN-01');
    assert.ok(typeof b.leadTimeDays === 'number');
  } else {
    assert.equal(b.warehouse, undefined);
  }
});
