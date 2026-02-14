# CQRS + Event Sourcing + Outbox マイクロサービス 実装計画（改善版）

## レビュー実施結果（3サイクル）

### レビュー1: 要件適合性の不足を補完
- Stream ID規則（Order/Invoice/Inventory）を全レイヤーで強制する方針を追加。
- `events + outbox` 同一トランザクション、かつアプリからメッセージ基盤へ直接 publish しない制約を明文化。
- Query API は Read Model 専用とし、Event Store 参照禁止を明文化。
- `If-Match` を更新系で必須化し、未指定時 `428 VersionRequired` を返す方針を追加。

### レビュー2: 実装粒度と責務分離を強化
- モノレポ構成を「コア」「DB」「メッセージング」「API」「Worker」に整理し、責務境界を明確化。
- Worker 共通コア（冪等・順序・DLQ）と、pull/http の受信アダプタ分離を明確化。
- DBスキーマへ `processed_events` / `projection_state` の更新規約を追記。
- エラー分類（400/404/409/428）と変換責務を API に固定。

### レビュー3: 検証観点を追加し実務運用性を強化
- 重複配信・順序入れ替わり・DLQ到達の E2E シナリオを追加。
- 受け入れ基準（DoD）をフェーズごとに追加。
- ローカル（NATS JetStream）とクラウド（Pub/Sub push）双方の運用手順を追加。

---

## 1. 目的と非機能要件

- 目的: 指定ビジネスロジックを厳守した注文/請求/在庫の CQRS + Event Sourcing 実装を、Outbox + 非同期 Projection で提供する。
- 配信前提: at-least-once（重複あり）。
- 順序保証: aggregateId（=streamId）単位。
- 永続化: Postgres を single source of truth とし、Write は `events` に append-only。
- Query 制約: Query API は Read Model のみ参照し、Event Store を直接参照しない。

---

## 2. ディレクトリ構成（モノレポ）

```text
cqrs-micro/
├── apps/
│   ├── api/
│   ├── worker-pull/
│   └── worker-http/
├── packages/
│   ├── core/
│   ├── db/
│   └── messaging/
├── migrations/
│   └── 001_init.sql
├── e2e/
├── docker/
│   └── nats/jetstream.conf
├── docker-compose.yml
├── package.json
├── pnpm-workspace.yaml
└── tsconfig.base.json
```

---

## 3. フェーズ計画

## フェーズ0: 基盤セットアップ

### 実装
- `pnpm workspace` 構成作成。
- TypeScript ESM（strict）を全体へ適用。
- Biome/Vitest 設定を配置。

### DoD
- `pnpm -r typecheck` が通る。
- `pnpm -r test` が空テストでも実行可能。

## フェーズ1: `packages/core`（ドメイン）

### 実装
- 共通型: `DomainEvent`, `AggregateRoot`, `StreamId` ヘルパー。
- Stream ID規則を関数で固定:
  - `Order-{orderId}`
  - `Invoice-{invoiceId}`
  - `Inventory-{warehouseId}-{productId}`
- Aggregate 実装:
  - Order: `create/addLine/confirm/ship/cancel`
  - Invoice: `issue/pay/void`
  - Inventory: `receive/reserve/release/ship`
- ルール違反はドメインエラーで返却。

### DoD
- 各集約で `decide/evolve` テストが通る。
- `event payload` が仕様と一致。

## フェーズ2: `packages/db`（Event Store + Outbox + Read Model）

### 実装
- `migrations/001_init.sql` を作成:
  - `events`（UNIQUE(stream_id, stream_version)）
  - `outbox`
  - `orders`, `order_lines`, `invoices`, `invoice_lines`, `inventory_items`, `inventory_ledger`
  - `projection_state(stream_id PK, last_version)`
  - `processed_events(event_id PK, processed_at)`
- `appendToStream(streamId, expectedVersion, events)` 実装。
- 同一トランザクションで `events` と `outbox` を同時更新。
- UNIQUE競合時は `ConcurrencyError`。

### DoD
- `appendToStream` 成功時に `events/outbox` の件数が一致。
- 競合時に 409 へ変換可能なエラー型で返る。

## フェーズ3: `packages/messaging`（Worker共通コア）

### 実装
- `ReceivedMessage` 抽象:
  - `body`, `eventId`, `streamId`, `streamVersion`, `eventType`, `attempts`, `ack`, `nack`
- `handleMessage` 共通コア:
  - `processed_events` 挿入（重複なら skip + ack）
  - `projection_state.last_version + 1` 以外は失敗扱い（nack）
  - Read Model 更新 + `projection_state` 更新を同一TX
  - 失敗回数 `>=10` で DLQ publish + ack

### DoD
- 重複イベントが二重反映されない。
- out-of-order を検知し再送待ちにできる。
- 10回失敗でDLQに隔離される。

## フェーズ4: `apps/api`（Command/Query）

### 実装
- Command API（必須エンドポイント）を実装。
- Query API（必須エンドポイント）を実装。
- 更新系で `If-Match` を必須化（create除く）。
- HTTPエラー変換:
  - ValidationError: 400
  - NotFound: 404
  - ConcurrencyError: 409
  - VersionRequired: 428
- Query レスポンスに `version` と必要に応じ `ETag: W/"v{version}"` を付与。

### DoD
- Command 成功: 201 `{ id(or streamId), version }`
- Query 成功: 200（単体は `{..., version}`、一覧は `{items, total}`）

## フェーズ5: Worker実行形態

### `apps/worker-pull`（NATS JetStream）
- pull購読、`ack/nack` 制御、常駐ループ。

### `apps/worker-http`（Pub/Sub push想定）
- HTTP受信、成功2xx/失敗非2xxで再送制御。

### DoD
- 両Workerが同一 `handleMessage` を利用。
- 受信アダプタ差分のみで切替可能。

## フェーズ6: Docker/E2E

### 実装
- `docker-compose.yml`: Postgres + NATS JetStream + api + worker-pull。
- E2E:
  - 正常系: 注文作成→明細追加→確定→出荷→Query確認
  - 重複系: 同一イベント再送で二重反映しない
  - 順序乱れ: version飛びを検知して再送待ち
  - DLQ系: 故障イベントが閾値超過でDLQへ移る

### DoD
- E2Eで上記4シナリオが再現・検証できる。

---

## 4. API/データ整合ルール（実装時の固定方針）

- Command 処理中に外部メッセージ基盤へ直接 publish しない。
- `events` と `outbox` のみを同一TXで更新し、配信は CDC に委譲。
- Projection は Worker 側のみで実行（同期Projection禁止）。
- Query は常に Read Model 参照のみ。

---

## 5. 開発順序（推奨）

1. `core` のドメインテストを完了  
2. `db` の migration + appendToStream を完成  
3. `messaging` の handleMessage（冪等/順序/DLQ）を完成  
4. `api` 実装  
5. `worker-pull` 実装  
6. `worker-http` 実装  
7. `docker-compose` と E2E整備

---

## 6. 実行コマンド（予定）

```bash
pnpm install
pnpm -r typecheck
pnpm -r test
docker compose up -d postgres nats
pnpm --filter @cqrs-micro/db test
docker compose up -d
pnpm --filter e2e test
```

---

## 7. 主要リスクと対策

- 順序乱れで投機的に失敗が増える:
  - 対策: nack再送 + attempts上限 + DLQ隔離。
- 重複配信でRead Model二重更新:
  - 対策: `processed_events(event_id PK)` で排除。
- 同時更新競合:
  - 対策: `UNIQUE(stream_id, stream_version)` と `If-Match` 運用。

