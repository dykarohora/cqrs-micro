# CQRS + Event Sourcing + Outbox マイクロサービス 実装計画

## Context

cqrs-playground には2つの既存実装がある:
1. **cqrs-learning**: Express 5 + Drizzle + Zod のクラスベースCQRS（同期Projection）
2. **cqrs-effect**: Effect Library の Decider Triad パターン（インメモリ）

cqrs-micro は、これらを踏まえて **Outbox + 非同期Projection Worker** でマイクロサービス化する本番レベルの実装。

---

## フェーズ 0: プロジェクト基盤セットアップ

### 作成ファイル
- `cqrs-micro/package.json` — ルートワークスペース（pnpm）
- `cqrs-micro/pnpm-workspace.yaml` — packages/*, apps/*, e2e
- `cqrs-micro/tsconfig.base.json` — ESM, ES2022, strict
- `cqrs-micro/biome.json` — cqrs-effect `/cqrs-effect/biome.json` から流用
- `cqrs-micro/vitest.workspace.ts`
- 各 packages/apps の `package.json`, `tsconfig.json`

### ディレクトリ構成
```
cqrs-micro/
├── packages/
│   ├── core/src/           # ドメイン + Projection抽象
│   │   ├── shared/         # decider, domain-event, event-envelope, errors, stream-id, id
│   │   ├── order/          # commands, events, errors, order (decide/evolve)
│   │   ├── invoice/        # commands, events, errors, invoice
│   │   ├── inventory/      # commands, events, errors, inventory (cqrs-effectから移植)
│   │   └── projection/     # projection, projection-handler (冪等+順序)
│   ├── db/src/             # EventStore/Outbox/ReadModel/TX
│   │   ├── client.ts       # @effect/sql-pg PgClient Layer
│   │   ├── event-store/    # pg-event-store (events+outbox同一TX)
│   │   ├── aggregate-repository/
│   │   ├── read-model/     # order/invoice/inventory + projection-state + processed-events
│   │   └── projections/    # order/invoice/inventory projector
│   └── messaging/src/      # ReceivedMessage, DLQ, NATS/PubSubアダプタ
│       ├── received-message.ts
│       ├── message-handler.ts  # 冪等+DLQ統合ハンドラ
│       ├── dlq.ts
│       ├── nats/           # JetStream subscriber + DLQ
│       └── pubsub/         # HTTP push handler + DLQ
├── apps/
│   ├── api/src/            # Command+Query HTTPサーバ (@effect/platform HttpRouter)
│   ├── worker-pull/src/    # NATS JetStream pull常駐
│   └── worker-http/src/    # HTTP push (Pub/Sub)
├── migrations/001_init.sql
├── docker-compose.yml      # Postgres + NATS JetStream + api + worker-pull
├── docker/nats/jetstream.conf
└── e2e/tests/
```

### 依存関係
- `@cqrs-micro/core`: effect, uuidv7
- `@cqrs-micro/db`: @cqrs-micro/core, @effect/sql, @effect/sql-pg
- `@cqrs-micro/messaging`: @cqrs-micro/core, @cqrs-micro/db, @nats-io/nats.js
- `apps/api`: @cqrs-micro/core, @cqrs-micro/db, @effect/platform, @effect/platform-node
- `apps/worker-pull`: @cqrs-micro/core, @cqrs-micro/db, @cqrs-micro/messaging
- `apps/worker-http`: @cqrs-micro/core, @cqrs-micro/db, @cqrs-micro/messaging, @effect/platform

---

## フェーズ 1: ドメインコア (packages/core) — 純粋関数TDD

DB不要。テストを先に書いてから実装する。

### 1-1: shared モジュール（cqrs-effectから移植）
- `decider.ts` ← `/cqrs-effect/src/domain/shared/decider.ts`
- `domain-event.ts` ← `/cqrs-effect/src/domain/shared/domain-event.ts`
- `event-envelope.ts` ← `/cqrs-effect/src/domain/shared/event-envelope.ts`
- `errors.ts` ← `/cqrs-effect/src/domain/shared/errors.ts`
- `stream-id.ts` — 3集約分に拡張: `forOrder`, `forInvoice`, `forInventory`
- `id.ts` — UUIDv7生成

### 1-2: Inventory集約（cqrs-effectから移植）
- `/cqrs-effect/src/domain/inventory/` をほぼそのまま移植
- テストも移植して動作確認

### 1-3: Order集約（新規TDD）
- `decide.test.ts` → `evolve.test.ts` → `events.ts` → `commands.ts` → `errors.ts` → `order.ts`
- Schema.TaggedClass でイベント/コマンド定義、Data.TaggedError でエラー
- 状態: Initial → Draft → Confirmed → Shipped / Cancelled
- ルール: 明細追加=Draftのみ、確定=Draft+lines>0、出荷=Confirmedのみ、キャンセル=Draft|Confirmed

### 1-4: Invoice集約（新規TDD）
- 同パターン。状態: Initial → Issued → Paid / Voided
- ルール: 支払い=Issuedのみ+amount一致、無効化=Issuedのみ

### 1-5: Projection抽象
- `Projector` interface: `eventTypes`, `apply(event, version)`
- `applyWithIdempotency`: processed_events重複チェック + projection_state.last_version+1順序チェック

---

## フェーズ 2: DB層 (packages/db) — 統合テスト

Docker Compose の PostgreSQL を使用。

### 2-1: SQLマイグレーション (`migrations/001_init.sql`)
- events (event_id PK, stream_id, stream_version, event_type, payload jsonb, metadata jsonb, occurred_at) — UNIQUE(stream_id, stream_version)
- outbox (outbox_id bigserial PK, event_id, stream_id, stream_version, event_type, payload, occurred_at, published_at)
- snapshots (stream_id PK, stream_version, state jsonb) — optional
- orders, order_lines, invoices, invoice_lines, inventory_items, inventory_ledger — Read Model
- projection_state (stream_id PK, last_version)
- processed_events (event_id PK, processed_at)

### 2-2: PgClient Layer (`@effect/sql-pg`)

### 2-3: EventStore + Outbox（同一TX）
- `appendToStream(streamId, events, expectedVersion)` — events + outbox 同一トランザクション書き込み
- UNIQUE制約違反 → ConcurrencyError
- `readStream(streamId, fromVersion)` — イベント列取得

### 2-4: AggregateRepository Layer
- `load(streamId, initialState, evolve)` → {state, version}
- `save(streamId, events, expectedVersion)` → {newVersion}

### 2-5: Projector実装（Order/Invoice/Inventory）
- cqrs-learning の Projector パターンを Effect 版に変換
- Read Model更新 + projection_state + processed_events を同一TXで

---

## フェーズ 3: メッセージング層 (packages/messaging)

### 3-1: ReceivedMessage型
- `body, eventId, streamId, streamVersion, eventType, attempts, ack(), nack()`

### 3-2: メッセージハンドラ（DLQ統合）
- Projector選択 → applyWithIdempotency → 成功=ack / 失敗でattempts>=10=DLQ+ack / 失敗=nack

### 3-3: NATS JetStream subscriber
- pull型。`Effect.acquireRelease` でコネクション管理
- consumer.consume() の非同期イテレータをEffect化

### 3-4: Pub/Sub push handler
- HTTP リクエスト → ReceivedMessage 変換。成功=200、失敗=500で再送

---

## フェーズ 4: APIサーバ (apps/api)

### ルーティング (@effect/platform HttpRouter)
Command:
- POST /api/orders, /api/orders/:id/lines, /confirm, /ship, /cancel
- POST /api/invoices, /api/invoices/:id/pay, /void
- POST /api/inventory/receive, /reserve, /release, /ship

Query:
- GET /api/orders/:id, /api/orders?status&limit&offset
- GET /api/invoices/:id, /api/invoices?status&limit&offset
- GET /api/inventory/availability?warehouseId&productId
- GET /api/inventory/ledger?warehouseId&productId&limit&offset

### レスポンス
- Command成功: 201 `{ id, version }`
- Query成功: 200 `{ ..., version }` / 一覧 `{ items, total }`
- ConcurrencyError: 409, ValidationError: 400, NotFound: 404

### エラーハンドリングミドルウェア
- ドメインエラー → HTTPステータスマッピング

---

## フェーズ 5: Worker (apps/worker-pull, apps/worker-http)

### なぜ2方式あるか

仕様要件:「Worker はデプロイ時に以下の2方式を選べるようにする（コアロジックは共通化する）」

コアロジック（Projection適用、冪等性チェック、DLQ処理）は `packages/messaging/message-handler.ts` に共通化し、メッセージの**受け取り方だけ**が異なる設計。

```
[Outbox] → [CDC] → [メッセージ基盤]
                         │
              ┌──────────┴──────────┐
              ▼                     ▼
        worker-pull            worker-http
      (自分でpullする)     (pushされてくる)
              │                     │
              └──────────┬──────────┘
                         ▼
              共通: message-handler
              (Projection適用・冪等・DLQ)
```

| | worker-pull (NATS) | worker-http (Pub/Sub) |
|---|---|---|
| 配信方式 | Worker が自分で **pull** する | Pub/Sub が Worker に **push** (HTTP POST) する |
| 常駐 | 常駐プロセス（forever loop） | HTTPリクエストを受けるだけ |
| ACK/NACK | 明示的に `msg.ack()` / `msg.nak()` を呼ぶ | HTTPステータスコードで制御（2xx=ACK, 非2xx=再送） |
| デプロイ先 | VM / コンテナ | Cloud Run / Cloud Functions 等のサーバレスに適合 |
| 用途 | ローカル開発 (Docker + NATS JetStream) | GCP 本番 (Cloud Pub/Sub push subscription) |

### worker-pull
- NATS接続 → consumer.consume() → handleMessage → forever loop
- Layer: PgClient + NatsSubscriber + NatsDLQ + Projectors

### worker-http
- HTTPサーバ + POST /push エンドポイント
- Pub/Sub push envelope → ReceivedMessage変換 → handleMessage
- 成功=200(ACK)、失敗=500(再送)

---

## フェーズ 6: Docker Compose + E2E

### docker-compose.yml
- postgres:16-alpine (port 5432, migrations volume)
- nats:2-alpine with JetStream (port 4222, 8222)
- api (port 3000, depends on postgres)
- worker-pull (depends on postgres + nats)

### E2Eシナリオ
- 注文作成 → 明細追加 → 確定 → 出荷 → Worker projection待ち → GET で Shipped 確認

---

## 再利用する既存コード

| ソース | 対象 | 用途 |
|--------|------|------|
| `/cqrs-effect/src/domain/shared/decider.ts` | Decider型 + fold | core/shared/decider.ts |
| `/cqrs-effect/src/domain/shared/domain-event.ts` | DomainEvent Schema | core/shared/ |
| `/cqrs-effect/src/domain/shared/event-envelope.ts` | wrapEvents | core/shared/ |
| `/cqrs-effect/src/domain/shared/errors.ts` | ConcurrencyError等 | core/shared/ |
| `/cqrs-effect/src/domain/inventory/` | Inventory集約全体 | core/inventory/ |
| `/cqrs-effect/src/infrastructure/eventstore/aggregate-repository.ts` | Repository パターン | db/aggregate-repository/ |
| `/cqrs-learning/src/infrastructure/projections/OrderProjector.ts` | Projector パターン | db/projections/ |
| `/cqrs-effect/biome.json` | Biome設定 | ルート |

---

## 検証方法

1. **ドメインテスト**: `pnpm --filter @cqrs-micro/core test` — 純粋関数テスト（DB不要）
2. **統合テスト**: `docker compose up -d postgres` → `pnpm --filter @cqrs-micro/db test` — DB統合テスト
3. **E2E**: `docker compose up` → `pnpm --filter e2e test` — 全体フロー検証
4. **手動確認**: curl で Command API → Worker ログで Projection 確認 → Query API で結果確認
