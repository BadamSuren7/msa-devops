#!/usr/bin/env node
// Хэрэглээ:
//   node loadtest/run.js --name baseline --url http://localhost:30090 --n 200 --c 10 --warmup 20 --mesh
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { percentile, parseMesh, meshDelta } from './lib.js';

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  if (!process.argv[i].startsWith('--')) continue;
  const k = process.argv[i].slice(2);
  const next = process.argv[i + 1];
  args[k] = next && !next.startsWith('--') ? next : true;
}
const name = args.name ?? 'run';
const base = args.url ?? 'http://localhost:30090';
const N = Number(args.n ?? 200);
const C = Number(args.c ?? 10);
const WARM = Number(args.warmup ?? 20);
const CLIENT_TIMEOUT = Number(args.timeout ?? 3000); // клиентийн хугацаа (мс)
const useMesh = Boolean(args.mesh);
const SKUS = ['SKU-1001', 'SKU-1002', 'SKU-1003']; // бүх нөхцөлд ижил өгөгдөл

const urlFor = (i) => `${base}/api/orders/preview?sku=${SKUS[i % SKUS.length]}&qty=1`;

async function one(i) {
  const t0 = performance.now();
  try {
    const r = await fetch(urlFor(i), { signal: AbortSignal.timeout(CLIENT_TIMEOUT) });
    let body = null;
    try { body = await r.json(); } catch { /* JSON биш */ }
    const ms = performance.now() - t0;
    const version = body?.inventory?.version ?? null;
    const ok = r.status === 200 && Boolean(version);
    return { i, status: r.status, ok, ms, version, upstreamMs: body?.inventory?.ms ?? null, fail: ok ? null : `http_${r.status}` };
  } catch (e) {
    return { i, status: 0, ok: false, ms: performance.now() - t0, version: null, upstreamMs: null,
      fail: e.name === 'TimeoutError' ? 'client_timeout' : 'connect_error' };
  }
}

async function pool(total, offset, collect) {
  let next = 0;
  const worker = async () => {
    while (true) {
      const k = next++;
      if (k >= total) return;
      const r = await one(offset + k);
      if (collect) collect.push(r);
    }
  };
  await Promise.all(Array.from({ length: C }, worker));
}

function snapshot() {
  const out = execSync('kubectl -n shop exec deploy/order -c istio-proxy -- pilot-agent request GET stats/prometheus',
    { encoding: 'utf8', maxBuffer: 100 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  return parseMesh(out);
}

(async () => {
  console.log(`[${name}] url=${base} n=${N} c=${C} warmup=${WARM} clientTimeout=${CLIENT_TIMEOUT}ms mesh=${useMesh}`);
  if (WARM > 0) await pool(WARM, 1000, null); // халаалт: тооцохгүй

  let meshBefore = null;
  if (useMesh) { try { meshBefore = snapshot(); } catch (e) { console.warn('mesh snapshot амжилтгүй:', e.message.split('\n')[0]); } }

  const results = [];
  const startedAt = new Date();
  const t0 = performance.now();
  await pool(N, 0, results);
  const durationMs = performance.now() - t0;
  const endedAt = new Date();

  let mesh = null;
  if (meshBefore) {
    try { mesh = meshDelta(meshBefore, snapshot()); } catch (e) { console.warn('mesh snapshot амжилтгүй:', e.message.split('\n')[0]); }
  }

  const okRes = results.filter((r) => r.ok);
  const all = results.map((r) => r.ms);
  const failures = {};
  for (const r of results) if (!r.ok) failures[r.fail] = (failures[r.fail] ?? 0) + 1;

  const perVersion = {};
  for (const v of ['v1', 'v2']) {
    const rs = okRes.filter((r) => r.version === v);
    perVersion[v] = {
      count: rs.length,
      p95: percentile(rs.map((r) => r.ms), 95),
      upstreamP95: percentile(rs.map((r) => r.upstreamMs).filter((x) => x != null), 95),
    };
  }

  const summary = {
    total: results.length,
    ok: okRes.length,
    successRate: +((okRes.length / results.length) * 100).toFixed(1),
    p50All: percentile(all, 50),
    p95All: percentile(all, 95),
    p95Ok: percentile(okRes.map((r) => r.ms), 95),
    max: Math.max(...all),
    rps: +((results.length / durationMs) * 1000).toFixed(1),
  };
  const round = (o) => JSON.parse(JSON.stringify(o, (_, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 10) / 10 : v)));
  const out = round({
    config: { name, url: base, n: N, c: C, warmup: WARM, clientTimeoutMs: CLIENT_TIMEOUT, skus: SKUS,
      startedAt: startedAt.toISOString(), endedAt: endedAt.toISOString(), durationMs },
    summary, perVersion, failures, mesh,
  });

  fs.mkdirSync('results', { recursive: true });
  fs.writeFileSync(`results/${name}.json`, JSON.stringify(out, null, 2));

  console.log(`\n== ${name} ==`);
  console.log(`цонх: ${out.config.startedAt} -> ${out.config.endedAt} (${Math.round(durationMs)} мс, ${summary.rps} req/s)`);
  console.log(`хүсэлт=${summary.total} амжилттай=${summary.ok} (${summary.successRate}%)  p50=${out.summary.p50All}мс  p95(бүгд)=${out.summary.p95All}мс  p95(амжилттай)=${out.summary.p95Ok}мс  max=${out.summary.max}мс`);
  console.log(`хариугаар: v1=${perVersion.v1.count} (p95 ${out.perVersion.v1.p95 ?? '-'}мс)  v2=${perVersion.v2.count} (p95 ${out.perVersion.v2.p95 ?? '-'}мс)`);
  console.log('алдаа:', Object.keys(failures).length ? failures : 'байхгүй');
  if (mesh) {
    console.log('mesh метрик (istio_requests_total, захиалгын sidecar -> inventory):');
    for (const r of mesh) console.log(`  ${r.workload.padEnd(14)} code=${r.code.padEnd(4)} flags=${r.flags.padEnd(3)} count=${r.count}`);
  }
  console.log(`-> results/${name}.json`);
})();
