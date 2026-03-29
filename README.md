# cqrs-micro

A reference implementation of CQRS + Event Sourcing + CDC pipeline.
The command side and query side are fully separated, and the Read Model is updated asynchronously via PostgreSQL WAL → Debezium → NATS JetStream.

## Tech Stack

| Category | Technology |
|----------|-----------|
| Language | TypeScript (ESM) / Node.js >= 24 |
| Functional runtime | [Effect](https://effect.website/) |
| HTTP framework | @effect/platform |
| Database | PostgreSQL 16 |
| Messaging | NATS JetStream 2.10 |
| CDC | Debezium 2.7 |
| Package manager | pnpm 10 (monorepo) |
| Testing | Vitest |
| Linter/Formatter | Biome |

---

## Architecture Overview

### CQRS + Event Sourcing

- **Command side**: All state changes are expressed as `decide(command, state) → events` written append-only to `event_store.events`
- **Query side**: Reads exclusively from `read_model.*` tables. Direct queries to the Event Store are not allowed
- **Projection**: Workers receive events delivered via Debezium CDC → NATS and update the Read Model asynchronously

### Resilience

| Mechanism | Implementation |
|-----------|---------------|
| Idempotency | `messaging.processed_events` records already-processed events to prevent duplicate application |
| Ordering guarantee | `messaging.projection_state` tracks the last version per stream; out-of-order events are NACKed |
| DLQ | Messages that fail 10 times are isolated to a Dead Letter Queue without blocking the main flow |
| Optimistic concurrency | Commands validate the aggregate version via the `If-Match` header |

---

## Directory Structure

```
cqrs-micro/
├── apps/
│   ├── api/           # REST API (commands + queries)  PORT 3000
│   ├── worker-pull/   # NATS JetStream pull consumer, updates Projection
│   └── worker-http/   # HTTP push receiver (for Pub/Sub)  PORT 4000
├── packages/
│   ├── core/          # Domain aggregates (Order / Invoice / Inventory)
│   ├── contracts/     # HTTP API schema definitions (@effect/platform)
│   ├── command-model/ # Event Store + Aggregate Repository (PostgreSQL)
│   └── read-model/    # Projection Applier + Read Model queries
├── e2e/               # End-to-end tests (Vitest)
├── migrations/        # DB schema (001_init.sql)
├── docker/            # Dockerfile × 3, NATS / Debezium configs
└── docs/              # plan.md / runbook.md / api-test.md
```

### Package Responsibilities

| Package | Role |
|---------|------|
| `@cqrs-micro/core` | Aggregate definitions for Order / Invoice / Inventory. `decide()` (business rule validation) and `evolve()` (state transition) implemented as pure functions |
| `@cqrs-micro/contracts` | Shared API schema using `@effect/platform`'s `HttpApiBuilder`. Single source of truth for request/response types |
| `@cqrs-micro/command-model` | Append-only Event Store on PostgreSQL and Aggregate Repository responsible for load/save |
| `@cqrs-micro/read-model` | Provides Projectors (event → SQL) and the Projection Applier (idempotency check, ordering control, DLQ) |
| `apps/api` | Exposes command handlers (`executeCreate` / `executeUpdate`) and query handlers (Read Model reads) as HTTP endpoints |
| `apps/worker-pull` | Pulls events from NATS JetStream, passes them to ProjectionApplier, and updates the Read Model |
| `apps/worker-http` | HTTP push endpoint for receiving Google Pub/Sub or similar (skeleton only) |

---

## Data Flow

### Command Processing (Write)

```
[HTTP Client]
    │  POST /api/orders
    ▼
[apps/api]
    │  AggregateRepository.load() → restore current state from Event Store
    │  decide(command, state)     → validate business rules in packages/core
    │  evolve(state, event)       → compute new state
    │  AggregateRepository.save() → INSERT into event_store.events
    ▼
[PostgreSQL: event_store.events]  ← append-only
```

### Async Projection (Read Model Update)

```
[PostgreSQL: event_store.events]
    │  WAL (Write-Ahead Log) — logical replication
    ▼
[Debezium CDC]
    │  ExtractNewRecordState — extract only new records
    │  RegexRouter — route to cqrs.events topic
    ▼
[NATS JetStream: CQRS_EVENTS stream]
    │  Pull Consumer (explicit ACK)
    ▼
[apps/worker-pull]
    │  ProjectionApplier
    │  ├─ Deduplication check (processed_events)
    │  ├─ Version ordering check (projection_state)
    │  └─ Projector.apply() → update read_model.*
    │
    │  On failure (attempts > 10)
    └─ Publish to DLQ → ACK to continue normal flow
    ▼
[PostgreSQL: read_model.*]
```

### Query Processing (Read)

```
[HTTP Client]
    │  GET /api/orders/:id
    ▼
[apps/api]
    │  SELECT from read_model.orders
    ▼
[Query result returned]
```

---

## Getting Started

### Prerequisites

- Docker / Docker Compose
- Node.js >= 24
- pnpm >= 10

### Quick Start

```bash
# Start all services (PostgreSQL / NATS / Debezium / API / Worker)
docker compose up -d
```

Verify services are running:

```bash
curl http://127.0.0.1:3000           # API
curl http://127.0.0.1:8222/healthz   # NATS
```

### Local Development (hot reload for apps only)

```bash
# Start dependent services (DB / NATS / Debezium) via Docker first
pnpm api:dev          # API dev server (PORT 3000)
pnpm worker-pull:dev  # Worker dev server
pnpm worker-http:dev  # HTTP Worker dev server (PORT 4000)
```

### E2E Tests

```bash
# Requires docker compose up -d to be complete
RUN_E2E=1 pnpm --filter @cqrs-micro/e2e test
# or
pnpm --filter @cqrs-micro/e2e test:e2e
```

### Stop

```bash
docker compose down
```

---

## Common Commands

| Command | Description |
|---------|-------------|
| `pnpm build` | Build all packages |
| `pnpm -r typecheck` | TypeScript type check |
| `pnpm -r test` | Run unit tests |
| `pnpm lint` | Biome lint |
| `pnpm fix` | Auto-fix code |
| `pnpm docker:build:api` | Build API Docker image |
| `pnpm docker:build:worker-pull` | Build worker-pull Docker image |

---

## API Endpoints

### Commands (Write)

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/orders` | Create order |
| POST | `/api/orders/:id/lines` | Add order line |
| POST | `/api/orders/:id/confirm` | Confirm order |
| POST | `/api/orders/:id/ship` | Ship order |
| POST | `/api/orders/:id/cancel` | Cancel order |
| POST | `/api/invoices` | Issue invoice |
| POST | `/api/invoices/:id/pay` | Pay invoice |
| POST | `/api/invoices/:id/void` | Void invoice |
| POST | `/api/inventory/receive` | Receive stock |
| POST | `/api/inventory/reserve` | Reserve stock |
| POST | `/api/inventory/release` | Release stock reservation |
| POST | `/api/inventory/ship` | Ship stock |

> Mutating commands require optimistic concurrency control via the `If-Match: <version>` header.

### Queries (Read)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/orders/:id` | Get order details |
| GET | `/api/orders` | List orders (`status` / `limit` / `offset` params) |
| GET | `/api/invoices/:id` | Get invoice details |
| GET | `/api/invoices` | List invoices |
| GET | `/api/inventory/availability` | Check inventory availability |
| GET | `/api/inventory/ledger` | Get inventory ledger |

See [`docs/api-test.md`](docs/api-test.md) for HTTP request examples.

---

## Documentation

| File | Contents |
|------|----------|
| [`docs/plan.md`](docs/plan.md) | Architecture details and phase-by-phase implementation plan |
| [`docs/runbook.md`](docs/runbook.md) | Detailed steps for local setup, build, and E2E |
| [`docs/api-test.md`](docs/api-test.md) | HTTP request samples |
