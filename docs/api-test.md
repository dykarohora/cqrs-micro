# API テストコマンド集 (xh)

ベースURL: `http://localhost:3000`

---

## Orders（注文）

### 注文作成

```sh
xh POST localhost:3000/api/orders \
  customerId=cust-1 \
  orderNumber=ORD-001
```

レスポンス例:
```json
{ "streamId": "Order-<uuid>", "version": 1 }
```

以降のコマンドで使用するため変数に保存する:

```sh
ORDER_ID=<uuid>   # streamId から "Order-" を除いた部分
VER=1
```

---

### 注文行追加

```sh
xh POST localhost:3000/api/orders/$ORDER_ID/lines \
  "if-match:W/\"v$VER\"" \
  productId=p-1 \
  productName=Widget \
  quantity:=2 \
  unitPrice:=1000
```

```sh
VER=2
```

---

### 注文確定

```sh
xh POST localhost:3000/api/orders/$ORDER_ID/confirm \
  "if-match:W/\"v$VER\""
```

```sh
VER=3
```

---

### 注文発送

```sh
xh POST localhost:3000/api/orders/$ORDER_ID/ship \
  "if-match:W/\"v$VER\"" \
  trackingNumber=TRACK-001
```

```sh
VER=4
```

---

### 注文キャンセル

> 注文確定前の状態で実行する

```sh
xh POST localhost:3000/api/orders/$ORDER_ID/cancel \
  "if-match:W/\"v$VER\"" \
  reason="在庫切れのため"
```

---

### 注文取得

```sh
xh GET localhost:3000/api/orders/$ORDER_ID
```

---

### 注文一覧

```sh
# 全件
xh GET localhost:3000/api/orders

# ステータスでフィルタ
xh GET localhost:3000/api/orders status==Shipped

# ページネーション
xh GET localhost:3000/api/orders limit==10 offset==0
```

---

## Invoices（請求書）

### 請求書発行

```sh
xh POST localhost:3000/api/invoices \
  orderId=$ORDER_ID \
  invoiceNumber=INV-001 \
  currency=JPY \
  dueDate=2026-04-30 \
  lines:='[{"productId":"p-1","description":"Widget x2","quantity":2,"unitPrice":1000}]'
```

```sh
INVOICE_ID=<uuid>   # streamId から "Invoice-" を除いた部分
INV_VER=1
```

---

### 請求書支払

```sh
xh POST localhost:3000/api/invoices/$INVOICE_ID/pay \
  "if-match:W/\"v$INV_VER\"" \
  amount:=2000
```

```sh
INV_VER=2
```

---

### 請求書無効化

> 未払い状態で実行する

```sh
xh POST localhost:3000/api/invoices/$INVOICE_ID/void \
  "if-match:W/\"v$INV_VER\"" \
  reason="注文キャンセルに伴う無効化"
```

---

### 請求書取得

```sh
xh GET localhost:3000/api/invoices/$INVOICE_ID
```

---

### 請求書一覧

```sh
# 全件
xh GET localhost:3000/api/invoices

# ステータスでフィルタ
xh GET localhost:3000/api/invoices status==Paid

# ページネーション
xh GET localhost:3000/api/invoices limit==10 offset==0
```

---

## Inventory（在庫）

### 在庫受領（初回 = if-match 不要）

```sh
xh POST localhost:3000/api/inventory/receive \
  warehouseId=wh-1 \
  productId=p-1 \
  quantity:=100 \
  reference=PO-001
```

```sh
INV_ITEM_VER=1
```

---

### 在庫受領（追加受領 = if-match 必須）

```sh
xh POST localhost:3000/api/inventory/receive \
  "if-match:W/\"v$INV_ITEM_VER\"" \
  warehouseId=wh-1 \
  productId=p-1 \
  quantity:=50 \
  reference=PO-002
```

```sh
INV_ITEM_VER=2
```

---

### 在庫予約

```sh
xh POST localhost:3000/api/inventory/reserve \
  "if-match:W/\"v$INV_ITEM_VER\"" \
  warehouseId=wh-1 \
  productId=p-1 \
  orderId=$ORDER_ID \
  quantity:=2
```

```sh
INV_ITEM_VER=3
```

---

### 在庫解放

```sh
xh POST localhost:3000/api/inventory/release \
  "if-match:W/\"v$INV_ITEM_VER\"" \
  warehouseId=wh-1 \
  productId=p-1 \
  orderId=$ORDER_ID \
  quantity:=2 \
  reason="注文キャンセル"
```

```sh
INV_ITEM_VER=4
```

---

### 在庫出荷

```sh
xh POST localhost:3000/api/inventory/ship \
  "if-match:W/\"v$INV_ITEM_VER\"" \
  warehouseId=wh-1 \
  productId=p-1 \
  orderId=$ORDER_ID \
  quantity:=2
```

---

### 在庫可用性照会

```sh
# 全件
xh GET localhost:3000/api/inventory/availability

# 倉庫・SKU で絞り込み（単一アイテム）
xh GET localhost:3000/api/inventory/availability \
  warehouseId==wh-1 \
  productId==p-1

# 倉庫のみで絞り込み
xh GET localhost:3000/api/inventory/availability warehouseId==wh-1
```

---

### 在庫台帳照会

```sh
# 全件
xh GET localhost:3000/api/inventory/ledger

# 倉庫・SKU で絞り込み
xh GET localhost:3000/api/inventory/ledger \
  warehouseId==wh-1 \
  productId==p-1

# ページネーション
xh GET localhost:3000/api/inventory/ledger limit==20 offset==0
```

---

## 典型的な注文フロー

```sh
# 1. 在庫受領
xh POST localhost:3000/api/inventory/receive \
  warehouseId=wh-1 productId=p-1 quantity:=100 reference=PO-001

# 2. 注文作成
xh POST localhost:3000/api/orders customerId=cust-1 orderNumber=ORD-001
#   → ORDER_ID, VER=1

# 3. 注文行追加
xh POST localhost:3000/api/orders/$ORDER_ID/lines \
  "if-match:W/\"v1\"" \
  productId=p-1 productName=Widget quantity:=2 unitPrice:=1000
#   → VER=2

# 4. 在庫予約
xh POST localhost:3000/api/inventory/reserve \
  "if-match:W/\"v1\"" \
  warehouseId=wh-1 productId=p-1 orderId=$ORDER_ID quantity:=2

# 5. 注文確定
xh POST localhost:3000/api/orders/$ORDER_ID/confirm "if-match:W/\"v2\""
#   → VER=3

# 6. 請求書発行
xh POST localhost:3000/api/invoices \
  orderId=$ORDER_ID invoiceNumber=INV-001 currency=JPY dueDate=2026-04-30 \
  lines:='[{"productId":"p-1","description":"Widget x2","quantity":2,"unitPrice":1000}]'
#   → INVOICE_ID, INV_VER=1

# 7. 在庫出荷
xh POST localhost:3000/api/inventory/ship \
  "if-match:W/\"v2\"" \
  warehouseId=wh-1 productId=p-1 orderId=$ORDER_ID quantity:=2

# 8. 注文発送
xh POST localhost:3000/api/orders/$ORDER_ID/ship \
  "if-match:W/\"v3\"" trackingNumber=TRACK-001

# 9. 請求書支払
xh POST localhost:3000/api/invoices/$INVOICE_ID/pay \
  "if-match:W/\"v1\"" amount:=2000

# 10. 最終状態確認
xh GET localhost:3000/api/orders/$ORDER_ID
xh GET localhost:3000/api/invoices/$INVOICE_ID
xh GET localhost:3000/api/inventory/availability warehouseId==wh-1 productId==p-1
```
