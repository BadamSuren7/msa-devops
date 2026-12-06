# Захиалга + Нөөцийн микросервис (Kubernetes, Istio, CI/CD)

order-service ---HTTP (Istio жинтэй чиглүүлэлт)---> inventory-service v1 / v2

| Зам | Тайлбар |
|---|---|
| inventory-service/ | Нөөцийн сервис (GET /stock/:sku). APP_VERSION, GIT_SHA, ARTIFICIAL_DELAY_MS |
| order-service/ | Захиалгын сервис (GET /api/orders/preview, POST /api/orders) |
| k8s/ | Namespace, Deployment, Service, DestinationRule |
| argocd/application.yaml | Argo CD Application (GitOps) |
| .github/workflows/ci.yaml | test -> build -> release |
| scripts/ | set-weights.sh, set-delay.sh, status.sh |
| loadtest/ | run.js (ачаалал + mesh метрик), compare.js (харьцуулах хүснэгт) |
| docs/ | architecture.png, cicd.png |

## Туршилтын команд
    ./scripts/set-weights.sh 0                       # суурь: бүгд v1
    node loadtest/run.js --name baseline --mesh
    ./scripts/set-weights.sh 10                      # canary 90/10
    node loadtest/run.js --name canary --mesh
    ./scripts/set-delay.sh 1500                      # v2-д саатал
    node loadtest/run.js --name delay --mesh
    ./scripts/set-weights.sh 0 && ./scripts/set-delay.sh 0   # буцаалт
    node loadtest/run.js --name rollback --mesh
    node loadtest/compare.js baseline canary delay rollback
