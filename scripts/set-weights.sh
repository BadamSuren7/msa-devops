#!/usr/bin/env bash
# Хэрэглээ: ./scripts/set-weights.sh <v2-д очих хувь 0-100>
#   0   -> суурь нөхцөл (бүгд v1)
#   10  -> canary 90/10
set -euo pipefail
V2="${1:?Хэрэглээ: set-weights.sh <v2 хувь 0-100>}"
V1=$((100 - V2))
cat <<YAML | kubectl apply -f -
apiVersion: networking.istio.io/v1
kind: VirtualService
metadata:
  name: inventory
  namespace: shop
spec:
  hosts:
    - inventory
  http:
    - route:
        - destination: { host: inventory, subset: v1 }
          weight: ${V1}
        - destination: { host: inventory, subset: v2 }
          weight: ${V2}
YAML
echo "Жин: v1=${V1}% v2=${V2}%"
