# CQRS Micro 実装タスク（レビュー3回反映版）

## 自己レビュー履歴（3回）

### 自己レビュー1
- 不足: タスクがフェーズ粒度のみで、実装順序の依存関係が曖昧。
- 改善: 各フェーズを「完了条件つきの具体タスク」に分解。

### 自己レビュー2
- 不足: API/Workerの受け入れテスト観点が弱い。
- 改善: 正常系・競合・重複・順序乱れ・DLQの検証タスクを追加。

### 自己レビュー3
- 不足: 実装後の運用観点（起動/監視/再実行手順）が不足。
- 改善: ローカル運用手順、失敗時の切り分け、最終チェックリストを追加。

---

## 0. 前提タスク（共通）

- [ ] `order.md` / `plan.md` の要件を固定化し、追加仕様は `docs/decisions.md` に記録する。
- [ ] 命名規則を固定する（streamId, eventType, version, expectedVersion）。
- [ ] エラー型ポリシーを固定する（Validation/NotFound/Concurrency/VersionRequired）。

完了条件:
- 要件変更が口頭運用されず、ドキュメントに追記される状態になっている。

---

## 1. フェーズ0: リポジトリ初期化

- [ ] `cqrs-micro/package.json` を作成（workspace scripts含む）。
- [ ] `cqrs-micro/pnpm-workspace.yaml` を作成（`apps/*`, `packages/*`, `e2e`）。
- [ ] `cqrs-micro/tsconfig.base.json` を作成（ESM + strict）。
- [ ] `cqrs-micro/biome.json` と `cqrs-micro/vitest.workspace.ts` を作成。
- [ ] 各 package/app の `package.json` / `tsconfig.json` を作成。

完了条件:
- `pnpm -r typecheck` が通る。
- `pnpm -r test` が実行可能。

---

## 2. フェーズ1: `packages/core`（ドメイン）

### 2.1 共通
- [ ] `DomainEvent` / `AggregateRoot` / `EventEnvelope` を実装。
- [ ] Stream ID関数を実装:
  - `Order-{orderId}`
  - `Invoice-{invoiceId}`
  - `Inventory-{warehouseId}-{productId}`
- [ ] UUIDv7ベースの `eventId` 生成を実装。

### 2.2 Order Aggregate
- [ ] `create` 実装（`OrderCreated`）。
- [ ] `addLine` 実装（Draftのみ）。
- [ ] `confirm` 実装（Draft + lines>0）。
- [ ] `ship` 実装（Confirmedのみ）。
- [ ] `cancel` 実装（Draft/Confirmedのみ）。
- [ ] decide/evolve テストを作成。

### 2.3 Invoice Aggregate
- [ ] `issue` 実装（`InvoiceIssued`）。
- [ ] `pay` 実装（Issuedのみ、amount一致）。
- [ ] `void` 実装（Issuedのみ）。
- [ ] decide/evolve テストを作成。

### 2.4 Inventory Aggregate
- [ ] `receive/reserve/release/ship` を仕様通り実装。
- [ ] 在庫制約（available/reserved）テストを作成。

完了条件:
- 各集約の仕様テストが通る。
- イベントpayloadが `order.md` と一致する。

---

## 3. フェーズ2: `packages/db`（Event Store + Outbox + Read Model）

### 3.1 マイグレーション
- [ ] `migrations/001_init.sql` を作成。
- [ ] `events` に `UNIQUE(stream_id, stream_version)` を設定。
- [ ] `outbox` を append-only で作成。
- [ ] Read Model テーブル群を作成。
- [ ] `projection_state` / `processed_events` を作成。

### 3.2 Event Store / Repository
- [ ] `appendToStream(streamId, expectedVersion, events)` を実装。
- [ ] 1TXで `events` + `outbox` 同時更新を実装。
- [ ] `readStream(streamId)` を実装。
- [ ] 競合時 `ConcurrencyError` へ正規化。
- [ ] Aggregate Repository（load/save）を実装。

完了条件:
- append成功時に `events/outbox` の件数一致。
- 競合テストで `ConcurrencyError` が返る。

---

## 4. フェーズ3: `packages/messaging`（Worker共通）

- [ ] `ReceivedMessage` 抽象を実装（`ack/nack` 含む）。
- [ ] `handleMessage` を実装（共通コア）。
- [ ] `processed_events` 重複検知で冪等処理を実装。
- [ ] `projection_state.last_version + 1` 順序チェックを実装。
- [ ] attempts閾値（10）で DLQ publish + ack を実装。
- [ ] エラー分類（再送可/不可）を明確化。

完了条件:
- 重複イベントが二重反映されない。
- 順序不整合で nack される。
- 10回失敗で DLQ へ移る。

---

## 5. フェーズ4: `apps/api`（Command/Query）

### 5.1 Command API
- [ ] Order系エンドポイント実装。
- [ ] Invoice系エンドポイント実装。
- [ ] Inventory系エンドポイント実装。
- [ ] 更新系で `If-Match` 必須（create除く）を実装。

### 5.2 Query API
- [ ] `GET /api/orders/:id` / list 実装。
- [ ] `GET /api/invoices/:id` / list 実装。
- [ ] `GET /api/inventory/availability` / `ledger` 実装。
- [ ] QueryがRead Modelのみを読むことをテストで担保。

### 5.3 HTTP契約
- [ ] 成功レスポンス形式を固定（201/200）。
- [ ] エラー変換を固定（400/404/409/428）。
- [ ] `ETag: W/"v{version}"` を付与。

完了条件:
- 必須APIがすべて疎通する。
- QueryからEvent Storeへアクセスしない。

---

## 6. フェーズ5: Workerアプリ

### 6.1 `apps/worker-pull`
- [ ] NATS JetStream購読アダプタ実装。
- [ ] 常駐loopで `handleMessage` を呼び出す。
- [ ] ack/nack動作を検証。

### 6.2 `apps/worker-http`
- [ ] Pub/Sub push用HTTPエンドポイント実装。
- [ ] 2xx=ACK / 非2xx=再送制御を実装。
- [ ] 受信payload検証とエラーハンドリングを実装。

完了条件:
- 両workerが共通コアを使い、受信方式のみ差し替えで動く。

---

## 7. フェーズ6: Docker + E2E

- [ ] `docker-compose.yml` 作成（postgres, nats, api, worker-pull）。
- [ ] JetStream設定ファイル作成。
- [ ] E2E正常系（注文作成→出荷→Query確認）を作成。
- [ ] E2E重複系（同一event再送）を作成。
- [ ] E2E順序乱れ系（version飛び）を作成。
- [ ] E2EDLQ系（10回失敗で隔離）を作成。

完了条件:
- 4つのE2Eシナリオが再現し、期待結果を満たす。

---

## 8. 運用タスク（ローカル/本番想定）

- [ ] 起動手順を `docs/runbook.md` に作成（local: NATS, cloud: Pub/Sub push）。
- [ ] 障害時の一次切り分け手順を記載（DB接続、consumer停止、DLQ増加）。
- [ ] 再処理手順を記載（DLQイベント再投入方針）。
- [ ] 最低限の監視項目を記載（処理遅延、nack率、DLQ件数）。

完了条件:
- 開発者以外が runbook を見て再現運用できる。

---

## 9. 最終チェックリスト

- [ ] ビジネスルールが `order.md` と一致。
- [ ] 同期Projectionを実装していない。
- [ ] Command処理中に直接publishしていない。
- [ ] QueryがRead Model専用になっている。
- [ ] 冪等・順序・DLQがすべて動作する。
- [ ] API仕様（HTTPコード/レスポンス）が契約通り。

