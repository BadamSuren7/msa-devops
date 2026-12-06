import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';

// Нөөцийн сервисийн хуурамч (stub) хувилбар
let stub, order, base;
let stubAvailable = 10;
let stubDelay = 0;

before(async () => {
  stub = http.createServer(async (req, res) => {
    if (stubDelay) await new Promise((r) => setTimeout(r, stubDelay));
    if (req.url === '/stock/NOPE') { res.writeHead(404); return res.end('{}'); }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ sku: 'SKU-1001', available: stubAvailable, version: 'v1', build: 'stub', pod: 'stub' }));
  });
  await new Promise((r) => stub.listen(0, r));
  order = createApp({ inventoryUrl: `http://127.0.0.1:${stub.address().port}`, timeoutMs: 200, quiet: true });
  await new Promise((r) => order.listen(0, r));
  base = `http://127.0.0.1:${order.address().port}`;
});
after(() => { order.close(); stub.close(); });

const post = (body) => fetch(`${base}/api/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const count = async () => (await (await fetch(`${base}/api/orders`)).json()).length;

test('preview: нөөц хүрэлцэнэ -> 200 canFulfill=true, хувилбар хариунд байна', async () => {
  stubAvailable = 10; stubDelay = 0;
  const r = await fetch(`${base}/api/orders/preview?sku=SKU-1001&qty=2`);
  assert.equal(r.status, 200);
  const b = await r.json();
  assert.equal(b.canFulfill, true);
  assert.equal(b.inventory.version, 'v1');
});

test('preview: нөөц хүрэлцэхгүй -> 200 canFulfill=false', async () => {
  stubAvailable = 1;
  const b = await (await fetch(`${base}/api/orders/preview?sku=SKU-1001&qty=5`)).json();
  assert.equal(b.canFulfill, false);
});

test('POST /api/orders: нөөц хүрвэл 201 CONFIRMED', async () => {
  stubAvailable = 10;
  const r = await post({ sku: 'SKU-1001', qty: 2 });
  assert.equal(r.status, 201);
  const o = await r.json();
  assert.equal(o.status, 'CONFIRMED');
  assert.equal((await fetch(`${base}/api/orders/${o.id}`)).status, 200);
});

test('POST /api/orders: нөөц хүрэлцэхгүй -> 409 REJECTED, захиалга хадгалагдахгүй', async () => {
  stubAvailable = 1;
  const before = await count();
  const r = await post({ sku: 'SKU-1001', qty: 5 });
  assert.equal(r.status, 409);
  assert.equal((await r.json()).reason, 'INSUFFICIENT_STOCK');
  assert.equal(await count(), before);
});

test('нөөцийн сервис удаан хариулбал -> 504, захиалга үүсэхгүй', async () => {
  stubAvailable = 10; stubDelay = 500; // timeout 200ms-ээс урт
  const before = await count();
  const r = await post({ sku: 'SKU-1001', qty: 1 });
  assert.equal(r.status, 504);
  assert.equal((await r.json()).reason, 'INVENTORY_TIMEOUT');
  stubDelay = 0;
  assert.equal(await count(), before);
});

test('нөөцийн сервис хүрэх боломжгүй -> 503', async () => {
  const dead = createApp({ inventoryUrl: 'http://127.0.0.1:1', timeoutMs: 300, quiet: true });
  await new Promise((r) => dead.listen(0, r));
  const r = await fetch(`http://127.0.0.1:${dead.address().port}/api/orders/preview?sku=SKU-1001&qty=1`);
  assert.equal(r.status, 503);
  assert.equal((await r.json()).reason, 'INVENTORY_UNAVAILABLE');
  dead.close();
});

test('оролтын шалгалт: буруу qty, хоосон sku -> 400', async () => {
  assert.equal((await post({ sku: 'SKU-1001', qty: 0 })).status, 400);
  assert.equal((await post({ sku: '', qty: 1 })).status, 400);
});
