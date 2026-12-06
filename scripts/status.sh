#!/usr/bin/env bash
# Байршсан хувилбарын товч тайлан: имиж tag, Pod, бодит хариу дахь build
set -euo pipefail
echo "== Deployment ба имиж"
kubectl -n shop get deploy -o custom-columns=NAME:.metadata.name,READY:.status.readyReplicas,IMAGE:.spec.template.spec.containers[0].image
echo; echo "== Pod (sidecar-тай бол READY 2/2)"
kubectl -n shop get pods -o wide
echo; echo "== Service"
kubectl -n shop get svc
echo; echo "== Istio чиглүүлэлт"
kubectl -n shop get virtualservice,destinationrule 2>/dev/null || true
echo; echo "== Хувилбар бүрийн бодит хариу"
for v in v1 v2; do
  echo -n "inventory-$v: "
  kubectl -n shop exec deploy/inventory-$v -c inventory -- wget -qO- http://localhost:3000/stock/SKU-1001 || echo "(хүрэх боломжгүй)"
  echo
done
