# CQRS Micro Runbook

## ローカル起動

```bash
cd cqrs-micro
docker compose up -d
```

起動確認:

```bash
curl -s http://127.0.0.1:8222/healthz
curl -s http://127.0.0.1:3000
curl -s http://127.0.0.1:4000/push -X POST -H 'content-type: application/json' -d '{}'
```

## E2E実行

前提: `docker compose up -d` 済み

```bash
cd cqrs-micro
RUN_E2E=1 pnpm --filter @cqrs-micro/e2e test
```

もしくは:

```bash
cd cqrs-micro
pnpm --filter @cqrs-micro/e2e test:e2e
```

## 停止

```bash
cd cqrs-micro
docker compose down
```

