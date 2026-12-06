import http from 'node:http';

export function createApp(opts = {}) {
  const inventoryUrl = opts.inventoryUrl ?? process.env.INVENTORY_URL ?? 'http://inventory:3000';
  const timeoutMs = Number(opts.timeoutMs ?? process.env.INVENTORY_TIMEOUT_MS ?? 1000);
  const quiet = opts.quiet ?? false;
  const orders = new Map(); // захиалгын сервис өөрийн өгөгдлийг (захиалга) өөрөө эзэмшинэ
  let seq = 0;

  const send = (res, status, body) => {
    const data = JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(data) });
    res.end(data);
  };

  // Нөөцийн сервис рүү HTTP дуудлага (Kubernetes-д энэ нэр Service DNS-ээр шийдэгдэнэ)
  async function checkStock(sku) {
    const t0 = performance.now();
    const ms = () => Math.round(performance.now() - t0);
    try {
      const r = await fetch(`${inventoryUrl}/stock/${encodeURIComponent(sku)}`, { signal: AbortSignal.timeout(timeoutMs) });
      if (r.status === 404) return { kind: 'unknown_sku', ms: ms() };
      if (!r.ok) return { kind: 'unavailable', status: r.status, ms: ms() };
      return { kind: 'ok', body: await r.json(), ms: ms() };
    } catch (e) {
      if (e.name === 'TimeoutError' || e.name === 'AbortError') return { kind: 'timeout', ms: ms() };
      return { kind: 'unavailable', error: e.cause?.code ?? e.message, ms: ms() };
    }
  }

  const validate = (sku, qty) => {
    if (typeof sku !== 'string' || !sku.trim()) return 'sku хоосон байж болохгүй';
    if (!Number.isInteger(qty) || qty < 1 || qty > 1000) return 'qty нь 1-1000 хоорондын бүхэл тоо байх ёстой';
    return null;
  };

  // Нөөцийн алдааг HTTP төлөв болгон хөрвүүлнэ; захиалга үүсгэхгүй
  const failureOf = (r) => {
    if (r.kind === 'unknown_sku') return [404, { status: 'NOT_CREATED', reason: 'UNKNOWN_SKU' }];
    if (r.kind === 'timeout') return [504, { status: 'NOT_CREATED', reason: 'INVENTORY_TIMEOUT', timeoutMs }];
    return [503, { status: 'NOT_CREATED', reason: 'INVENTORY_UNAVAILABLE' }];
  };

  const readBody = (req) => new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 10_000) { reject(new Error('too_large')); req.destroy(); } });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(new Error('bad_json')); } });
    req.on('error', reject);
  });

  return http.createServer(async (req, res) => {
    const start = Date.now();
    const url = new URL(req.url, 'http://localhost');
    let upstream = '-';
    let upstreamMs = '-';
    const reply = (status, body) => {
      send(res, status, body);
      if (!quiet && url.pathname !== '/health') {
        console.log(`${new Date().toISOString()} order ${req.method} ${url.pathname} ${status} ${Date.now() - start}ms upstream_version=${upstream} upstream_ms=${upstreamMs}`);
      }
    };

    try {
      if (req.method === 'GET' && url.pathname === '/health') return reply(200, { status: 'ok' });

      // Унших үйлдэл: захиалга үүсгэхгүй, нөөц хүрэх эсэхийг шалгана (ачааллын туршилтад)
      if (req.method === 'GET' && url.pathname === '/api/orders/preview') {
        const sku = url.searchParams.get('sku') ?? '';
        const qty = Number(url.searchParams.get('qty') ?? 1);
        const err = validate(sku, qty);
        if (err) return reply(400, { error: err });
        const r = await checkStock(sku);
        upstreamMs = r.ms;
        if (r.kind !== 'ok') return reply(...failureOf(r));
        upstream = r.body.version;
        return reply(200, {
          sku, qty, canFulfill: r.body.available >= qty, available: r.body.available,
          inventory: { version: r.body.version, build: r.body.build, pod: r.body.pod, ms: r.ms },
        });
      }

      if (req.method === 'POST' && url.pathname === '/api/orders') {
        let body;
        try { body = await readBody(req); } catch { return reply(400, { error: 'JSON буруу байна' }); }
        const err = validate(body.sku, body.qty);
        if (err) return reply(400, { error: err });
        const r = await checkStock(body.sku);
        upstreamMs = r.ms;
        if (r.kind !== 'ok') return reply(...failureOf(r));
        upstream = r.body.version;
        if (r.body.available < body.qty) {
          return reply(409, { status: 'REJECTED', reason: 'INSUFFICIENT_STOCK', available: r.body.available });
        }
        const order = {
          id: `ORD-${String(++seq).padStart(5, '0')}`, sku: body.sku, qty: body.qty, status: 'CONFIRMED',
          createdAt: new Date().toISOString(),
          inventory: { version: r.body.version, build: r.body.build, ms: r.ms },
        };
        orders.set(order.id, order);
        return reply(201, order);
      }

      if (req.method === 'GET' && url.pathname === '/api/orders') return reply(200, [...orders.values()]);
      const m = req.method === 'GET' && url.pathname.match(/^\/api\/orders\/(ORD-\d+)$/);
      if (m) {
        const o = orders.get(m[1]);
        return o ? reply(200, o) : reply(404, { error: 'ORDER_NOT_FOUND' });
      }
      reply(404, { error: 'NOT_FOUND' });
    } catch (e) {
      console.error(e);
      reply(500, { error: 'INTERNAL_ERROR' });
    }
  });
}
