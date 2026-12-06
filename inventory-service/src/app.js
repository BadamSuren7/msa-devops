import http from 'node:http';

// v2 өөрчлөлт: эндээс false -> true болгоход хариунд агуулахын мэдээлэл нэмэгдэнэ
export const FEATURES = { warehouseInfo: false };

const CATALOG = {
  'SKU-1001': { name: 'Зөөврийн компьютер', available: 25 },
  'SKU-1002': { name: 'Хулгана', available: 120 },
  'SKU-1003': { name: 'Дэлгэц', available: 8 },
  'SKU-1004': { name: 'Принтер', available: 0 }, // нөөцгүй бараа
};

export function createApp(opts = {}) {
  const version = opts.version ?? process.env.APP_VERSION ?? 'v1';
  const build = opts.build ?? process.env.GIT_SHA ?? 'dev';
  const pod = opts.pod ?? process.env.POD_NAME ?? 'local';
  const delayMs = Number(opts.delayMs ?? process.env.ARTIFICIAL_DELAY_MS ?? 0);
  const quiet = opts.quiet ?? false;

  const send = (res, status, body) => {
    const data = JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(data) });
    res.end(data);
  };

  return http.createServer(async (req, res) => {
    const start = Date.now();
    const url = new URL(req.url, 'http://localhost');
    const log = (status) => {
      if (quiet || url.pathname === '/health') return;
      console.log(`${new Date().toISOString()} inventory version=${version} build=${build} ${req.method} ${url.pathname} ${status} ${Date.now() - start}ms delay=${delayMs}`);
    };

    if (req.method === 'GET' && url.pathname === '/health') {
      return send(res, 200, { status: 'ok', version, build });
    }

    const m = req.method === 'GET' && url.pathname.match(/^\/stock\/([^/]+)$/);
    if (m) {
      if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs)); // тестийн саатал
      const sku = decodeURIComponent(m[1]);
      const item = CATALOG[sku];
      if (!item) {
        send(res, 404, { error: 'UNKNOWN_SKU', sku });
        return log(404);
      }
      const body = { sku, name: item.name, available: item.available, version, build, pod };
      if (FEATURES.warehouseInfo) {
        body.warehouse = 'ULN-01';
        body.leadTimeDays = item.available > 0 ? 1 : 7;
      }
      send(res, 200, body);
      return log(200);
    }

    send(res, 404, { error: 'NOT_FOUND' });
    log(404);
  });
}
