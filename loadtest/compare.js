#!/usr/bin/env node
// Хэрэглээ: node loadtest/compare.js baseline canary delay
import fs from 'node:fs';

const names = process.argv.slice(2);
if (!names.length) { console.error('Хэрэглээ: node loadtest/compare.js <нэр1> <нэр2> ...'); process.exit(1); }

const meshCount = (mesh, suffix) => (mesh ? mesh.filter((r) => r.workload.endsWith(suffix)).reduce((a, r) => a + r.count, 0) : null);
const f = (x) => (x == null ? '-' : x);

console.log('| Нөхцөл | Хүсэлт | v1 (хариугаар) | v2 (хариугаар) | v1 (mesh) | v2 (mesh) | Амжилт % | p95 бүгд, мс | p95 амжилттай, мс | p95 v1, мс | p95 v2, мс | Алдаа |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const n of names) {
  const r = JSON.parse(fs.readFileSync(`results/${n}.json`, 'utf8'));
  const fails = Object.entries(r.failures).map(([k, v]) => `${k}=${v}`).join(', ') || '-';
  console.log(`| ${n} | ${r.summary.total} | ${r.perVersion.v1.count} | ${r.perVersion.v2.count} | ${f(meshCount(r.mesh, 'v1'))} | ${f(meshCount(r.mesh, 'v2'))} | ${r.summary.successRate} | ${f(r.summary.p95All)} | ${f(r.summary.p95Ok)} | ${f(r.perVersion.v1.p95)} | ${f(r.perVersion.v2.p95)} | ${fails} |`);
}
