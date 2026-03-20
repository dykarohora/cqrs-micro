CREATE SCHEMA event_store;
CREATE SCHEMA read_model;
CREATE SCHEMA messaging;

-- Event Store (append-only)
CREATE TABLE event_store.events (
  event_id       TEXT PRIMARY KEY,
  stream_id      TEXT NOT NULL,
  stream_version INTEGER NOT NULL,
  event_type     TEXT NOT NULL,
  payload        JSONB NOT NULL,
  metadata       JSONB NOT NULL DEFAULT '{}',
  occurred_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_events_stream_version UNIQUE (stream_id, stream_version)
);
CREATE INDEX idx_events_stream ON event_store.events (stream_id, stream_version);

-- Snapshots (optional)
CREATE TABLE event_store.snapshots (
  stream_id      TEXT PRIMARY KEY,
  stream_version INTEGER NOT NULL,
  state          JSONB NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Read Model: Orders
CREATE TABLE read_model.orders (
  id                  TEXT PRIMARY KEY,
  order_number        TEXT NOT NULL UNIQUE,
  customer_id         TEXT NOT NULL,
  status              TEXT NOT NULL,
  confirmed_at        TIMESTAMPTZ,
  shipped_at          TIMESTAMPTZ,
  cancelled_at        TIMESTAMPTZ,
  cancellation_reason TEXT,
  tracking_number     TEXT,
  version             INTEGER NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE read_model.order_lines (
  id           TEXT PRIMARY KEY,
  order_id     TEXT NOT NULL REFERENCES read_model.orders(id) ON DELETE CASCADE,
  product_id   TEXT NOT NULL,
  product_name TEXT NOT NULL,
  quantity     INTEGER NOT NULL,
  unit_price   NUMERIC(12,2) NOT NULL,
  line_total   NUMERIC(12,2) NOT NULL
);

-- Read Model: Invoices
CREATE TABLE read_model.invoices (
  id              TEXT PRIMARY KEY,
  order_id        TEXT NOT NULL,
  invoice_number  TEXT NOT NULL UNIQUE,
  status          TEXT NOT NULL,
  total_amount    NUMERIC(12,2) NOT NULL,
  currency        TEXT NOT NULL,
  due_date        DATE NOT NULL,
  paid_at         TIMESTAMPTZ,
  voided_at       TIMESTAMPTZ,
  void_reason     TEXT,
  version         INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE read_model.invoice_lines (
  id          TEXT PRIMARY KEY,
  invoice_id  TEXT NOT NULL REFERENCES read_model.invoices(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  quantity    INTEGER NOT NULL,
  unit_price  NUMERIC(12,2) NOT NULL,
  line_total  NUMERIC(12,2) NOT NULL
);

-- Read Model: Inventory
CREATE TABLE read_model.inventory_items (
  id                TEXT PRIMARY KEY,
  warehouse_id      TEXT NOT NULL,
  product_id        TEXT NOT NULL,
  quantity_on_hand  INTEGER NOT NULL DEFAULT 0,
  quantity_reserved INTEGER NOT NULL DEFAULT 0,
  version           INTEGER NOT NULL DEFAULT 0,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_inventory_warehouse_product UNIQUE (warehouse_id, product_id)
);

CREATE TABLE read_model.inventory_ledger (
  id           TEXT PRIMARY KEY,
  warehouse_id TEXT NOT NULL,
  product_id   TEXT NOT NULL,
  event_type   TEXT NOT NULL,
  quantity     INTEGER NOT NULL,
  reference    TEXT,
  occurred_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Messaging: Projection State (Worker progress tracking)
CREATE TABLE messaging.projection_state (
  stream_id    TEXT PRIMARY KEY,
  last_version INTEGER NOT NULL DEFAULT 0
);

-- Messaging: Processed Events (idempotency check)
CREATE TABLE messaging.processed_events (
  event_id     TEXT PRIMARY KEY,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
