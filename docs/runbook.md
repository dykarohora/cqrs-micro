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

`worker-pull` のメッセージング実装切替:

- `MESSAGING_BACKEND=nats` (既定)
- `MESSAGING_BACKEND=pubsub` (雛形のみ・未実装)
- `MESSAGING_BACKEND=kafka` (雛形のみ・未実装)

## tsup ビルド

```bash
cd cqrs-micro
pnpm run build:api
pnpm run build:worker-pull
pnpm run build:worker-http
```

## Docker イメージビルド

```bash
cd cqrs-micro
pnpm run docker:build:api
pnpm run docker:build:worker-pull
pnpm run docker:build:worker-http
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
