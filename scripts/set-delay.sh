#!/usr/bin/env bash
# Хэрэглээ: ./scripts/set-delay.sh <мс>   (0 = саатал байхгүй)
# Нөөцийн сервисийн v2-д тестийн саатал оруулна (Pod шинээр эхэлнэ)
set -euo pipefail
MS="${1:?Хэрэглээ: set-delay.sh <мс>}"
kubectl -n shop set env deploy/inventory-v2 ARTIFICIAL_DELAY_MS="${MS}"
kubectl -n shop rollout status deploy/inventory-v2 --timeout=120s
echo "inventory-v2 саатал = ${MS} мс"
