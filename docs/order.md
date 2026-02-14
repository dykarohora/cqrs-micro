この学習用、在庫管理＆注文管理APIをマイクロサービスにしてみましょう。あたらしくcqrs-microというディレクトリを作ったので、そこに新しくプロジェクトを作ってください。以下に指示文書を作りましたので、それに従ってまずは計画を立てて計画ファイルを出力してください。

あなたはTypeScript/Node.js + Effect のシニアエンジニアです。
以下の「ビジネスロジック仕様」を踏襲して、CQRS + Event Sourcing + Outbox(+CDC) の注文管理システムを実装可能な粒度で一式作ってください。

# 重要な前提（採用するシステム要件）
- Event Sourcing + CQRS を採用する。
- Write（Command）は Event Store（Postgres）にイベントを追記する。Aggregateの現在状態はイベント列から復元する（snapshotは任意）。
- Read（Query）は Projection が構築した Read Model を読む。Event StoreはQueryでは参照しない。
- Outboxパターンを採用する：Command処理はDBトランザクション内で events（イベントストア） と outbox を同時に更新する。アプリはメッセージ基盤へ直接publishしない。
- CDCは別ツール/別プロセスで outbox をメッセージ基盤へ流す想定（CDC自体の実装は不要）。ただし Worker 側は「メッセージ基盤から受信→プロジェクション更新」を実装すること。
- 配送は at-least-once を前提とする（重複配信あり）。購読側で冪等（idempotent）にする。
- 順序保証は「aggregateId（=streamId）単位」で良い。全体順序は不要。
- DLQを実装する：失敗が一定回数（例 10回）を超えたら DLQ に隔離し、元メッセージは完了扱いにする。
- ローカル実行（Docker）: NATS JetStream + Postgres を想定。
- クラウド（GCP）: Cloud Pub/Sub を想定。
- Worker はデプロイ時に以下の2方式を選べるようにする（コアロジックは共通化する）：
  1) pull常駐型（NATS JetStream等、ack/nack可能）
  2) HTTP push型（Pub/Sub push想定。成功=2xxがACK、失敗=非2xxで再送）

# 技術スタック（指示）
- Runtime: Node.js + TypeScript (ESM)
- Effect を利用（APIサーバ/workerのコアロジックをEffectで記述）
- DB: PostgreSQL（Drizzle等は任意。SQL直書きでもOK）
- Validation: Effect Schema か Zod どちらでもOK（どちらかに統一）
- テスト: Vitest（任意）

# ドメイン（ビジネスロジック仕様：ここは必ず踏襲）
以下の Aggregate / コマンド / イベント / ルールをそのまま実装してください。
（システム要件やテーブルはこのプロンプトに従うこと。同期プロジェクションを同一トランザクションで行う方式は採用しない）

## 共通
- DomainEvent:
  - eventId: string (UUID v7 推奨)
  - eventType: string
  - aggregateId: string  // streamIdと同義（例: "Order-..."）
  - occurredAt: Date
  - payload: object
  - metadata: object (optional)
- AggregateRoot:
  - id, version（最後にロードしたstream_version）, uncommittedEvents
  - loadFromHistory(events), applyEvent(event), applyChange(event)

## Stream ID規則（必須）
- Order: `Order-{orderId}`
- Invoice: `Invoice-{invoiceId}`
- Inventory: `Inventory-{warehouseId}-{productId}`

## Order Aggregate
状態:
- id, customerId, orderNumber
- status: Draft | Confirmed | Shipped | Cancelled
- lines: OrderLine[]
- confirmedAt, shippedAt, cancelledAt, trackingNumber, cancellationReason
コマンド:
- create(id, customerId, orderNumber) -> OrderCreated
- addLine(productId, productName, quantity, unitPrice) -> OrderLineAdded
- confirm() -> OrderConfirmed
- ship(trackingNumber) -> OrderShipped
- cancel(reason) -> OrderCancelled
ルール:
- 明細追加: Draftのみ
- 確定: Draft かつ lines.length > 0
- 出荷: Confirmedのみ
- キャンセル: Draft または Confirmedのみ（Shipped後は不可）
イベントpayload:
- OrderCreated { orderId, customerId, orderNumber }
- OrderLineAdded { lineId, productId, productName, quantity, unitPrice }
- OrderConfirmed { confirmedAt }
- OrderShipped { shippedAt, trackingNumber }
- OrderCancelled { cancelledAt, reason }

## Invoice Aggregate
状態:
- id, orderId, invoiceNumber
- status: Issued | Paid | Voided
- lines: InvoiceLine[]
- totalAmount, currency, dueDate
- paidAt, voidedAt, voidReason
コマンド:
- issue(id, orderId, invoiceNumber, lines, currency, dueDate) -> InvoiceIssued
- pay(amount) -> InvoicePaid
- void(reason) -> InvoiceVoided
ルール:
- 支払い: Issuedのみ、amountはtotalAmountと一致
- 無効化: Issuedのみ
イベントpayload:
- InvoiceIssued { invoiceId, orderId, invoiceNumber, lines, totalAmount, currency, dueDate }
- InvoicePaid { paidAt, paidAmount }
- InvoiceVoided { voidedAt, reason }

## Inventory Aggregate
状態:
- warehouseId, productId
- quantityOnHand, quantityReserved
コマンド:
- receive(warehouseId, productId, quantity, reference) -> StockReceived
- reserve(orderId, quantity) -> StockReserved
- release(orderId, quantity, reason) -> StockReleased
- ship(orderId, quantity) -> StockShipped
ルール:
- 引当: available(onHand - reserved) >= quantity
- リリース: reserved >= quantity
- 出庫: reserved >= quantity（reservedとonHand両方減らす）
イベントpayload:
- StockReceived { warehouseId, productId, quantity, reference }
- StockReserved { orderId, quantity }
- StockReleased { orderId, quantity, reason }
- StockShipped { orderId, quantity }

# API仕様（このビジネス要件を満たす）
Command API（例。RESTでOK。パスは多少変えてもよいが、機能は必須）:
- POST /api/orders { customerId, orderNumber }
- POST /api/orders/:id/lines { lines: [{ productId, productName, quantity, unitPrice }] }
- POST /api/orders/:id/confirm
- POST /api/orders/:id/ship { trackingNumber }
- POST /api/orders/:id/cancel { reason }
- POST /api/invoices { orderId, invoiceNumber, lines, currency, dueDate }
- POST /api/invoices/:id/pay { amount }
- POST /api/invoices/:id/void { reason }
- POST /api/inventory/receive { warehouseId, productId, quantity, reference }
- POST /api/inventory/reserve { warehouseId, productId, orderId, quantity }
- POST /api/inventory/release { warehouseId, productId, orderId, quantity, reason }
- POST /api/inventory/ship { warehouseId, productId, orderId, quantity }

Query API（Read Model参照のみ）:
- GET /api/orders/:id
- GET /api/orders?status=&limit=&offset=
- GET /api/invoices/:id
- GET /api/invoices?status=&limit=&offset=
- GET /api/inventory/availability?warehouseId=&productId=
- GET /api/inventory/ledger?warehouseId=&productId=&limit=&offset=

レスポンス:
- Command成功: 201 { id(or streamId), version }
- Query成功: 200 { ... , version } / 一覧 { items, total }
- ETag: W/"v{version}" を Query に付与（任意）
- ConcurrencyError: 409
- ValidationError: 400
- NotFound: 404
- VersionRequired: 428（If-Match未指定などを採用するなら）

# 永続化（採用するデータモデル要件）
## Event Store（必須）
- events: append-only
  - event_id (uuid/text), stream_id(text), stream_version(int), event_type(text), payload(jsonb), metadata(jsonb), occurred_at(timestamptz)
  - UNIQUE(stream_id, stream_version)
- snapshots: optional（実装してもよいが必須ではない）

## Outbox（必須）
- outbox: append-only（CDCに拾わせる前提）
  - outbox_id (bigserial/uuid), event_id, stream_id, stream_version, event_type, payload, occurred_at, published_at(optional)

## Read Model（必須）
- orders, order_lines, invoices, invoice_lines, inventory_items, inventory_ledger（内容は必要最低限でもよいが、上記Queryを満たすこと）
- projection_state:
  - stream_id PK, last_version int
- processed_events:
  - event_id PK, processed_at timestamptz

# Projection Worker（必須）
- Workerの共通コア: Projection.apply(event): Effect<void>
  - 冪等: processed_eventsに event_id をINSERT（UNIQUE違反ならスキップ）
  - 順序: projection_state.last_version+1 でない場合は失敗扱い（再送で順序が整うのを待つ）で良い
  - Read Model更新とprojection_state更新は同一トランザクションで
- DLQ:
  - 失敗が閾値を超えたら DLQへ publish し、元メッセージは完了扱い
  - DLQ payload: event, error, attempts, receivedAt
- 起動方式:
  - worker-pull: NATS JetStream想定。ReceivedMessage{body, ack, nack} を受けて forever で回す
  - worker-http: Pub/Sub push想定。HTTP request -> event decode -> apply -> 2xx/非2xxでACK/再送制御

# 実装してほしい成果物
1) モノレポのディレクトリ構成案
   - packages/core（domain + event types + aggregates + projection core）
   - packages/db（event store/outbox/read model/tx）
   - packages/messaging（ReceivedMessage抽象、DLQ抽象、NATS/PubSubアダプタ）
   - apps/api（Command+Query HTTP server）
   - apps/worker-pull（常駐）
   - apps/worker-http（push/FaaS）
2) 主要TypeScriptコード（実装可能な粒度）
   - Aggregate復元、コマンド実行、イベント生成、appendToStream(expectedVersion)
   - 同一TXで events + outbox に書き込む
   - Queryはread modelを読むだけ
   - Workerのコア（冪等・順序・DLQ）
3) SQLマイグレーション（CREATE TABLE）
4) ローカル docker-compose.yml（Postgres + NATS JetStream + api + worker-pull）
5) 使い方メモ（起動コマンド、環境変数、ローカルでの流れ）
6) 可能なら最小のE2Eシナリオ（注文作成→明細追加→確定→出荷→Queryで確認、など）

# 注意
- 「ビジネスロジック（ルールとイベント）」はこのプロンプトの通りに実装する。
- ただしシステム構成は Outbox + 非同期Projection（Worker） を採用し、同期Projection（同一トランザクションでReadModel更新）にはしない。
- 重複配信や順序乱れを想定した冪等/順序検証/DLQは省略しない。
- コード中心で、ファイル単位で出力する（説明だけで終わらない）。

以上を満たす、実務で動かせるレベルの一式を出力してください。
