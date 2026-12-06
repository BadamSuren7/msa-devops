// Нийтлэг функцууд: персентиль, mesh метрик задлах

// Nearest-rank персентиль (жишээ нь p95)
export function percentile(values, q) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.max(0, Math.ceil((q / 100) * s.length) - 1)];
}

// Envoy-ийн /stats/prometheus гаралтаас захиалгын sidecar-аас нөөцийн сервис рүү очсон хүсэлтийг задална
export function parseMesh(text) {
  const res = {};
  for (const line of text.split('\n')) {
    if (!line.startsWith('istio_requests_total{')) continue;
    if (!line.includes('destination_service_name="inventory"')) continue;
    const labels = Object.fromEntries([...line.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
    const value = Number(line.slice(line.lastIndexOf(' ') + 1));
    const key = `${labels.destination_workload ?? 'unknown'}|${labels.response_code ?? '?'}|${labels.response_flags ?? '-'}`;
    res[key] = (res[key] ?? 0) + value;
  }
  return res;
}

// Хоёр snapshot-ын зөрүү -> [{workload, code, flags, count}]
export function meshDelta(before, after) {
  const rows = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const count = (after[key] ?? 0) - (before[key] ?? 0);
    if (count <= 0) continue;
    const [workload, code, flags] = key.split('|');
    rows.push({ workload, code, flags, count });
  }
  return rows.sort((a, b) => a.workload.localeCompare(b.workload) || a.code.localeCompare(b.code));
}
