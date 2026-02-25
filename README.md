# Station Transfers API

A production-quality NestJS API for idempotent ingestion of station transfer events and per-station reconciliation summaries.

## Tech Stack

- **NestJS 11** — framework
- **TypeORM** — ORM + query builder
- **PostgreSQL 16** — storage with unique-constraint-based idempotency
- **class-validator / class-transformer** — request validation
- **@nestjs/swagger** — OpenAPI docs
- **Jest + Supertest** — e2e integration tests

---

## API Endpoints

### `POST /transfers`

Ingest a batch of transfer events. Idempotent — duplicate `event_id` values are silently skipped.

**Request body:**
```json
{
  "events": [
    {
      "event_id": "evt-001",
      "station_id": "S1",
      "amount": 100.50,
      "status": "approved",
      "created_at": "2024-01-15T10:30:00Z"
    }
  ]
}
```

**Response:**
```json
{ "inserted": 1, "duplicates": 0 }
```

---

### `GET /stations/:station_id/summary`

Returns reconciliation summary for a station. Returns zeroed-out response (not 404) if the station has no events.

**Response:**
```json
{
  "station_id": "S1",
  "total_approved_amount": 250.75,
  "events_count": 5
}
```

---

## Local Development

### Prerequisites

- Node.js v20+
- PostgreSQL running locally (or use Docker)

### Setup

```bash
# Install dependencies
npm install

# Start in dev mode (with hot reload)
npm run start:dev
```

### curl Examples

```bash
# Ingest events
curl -X POST http://localhost:3000/transfers \
  -H "Content-Type: application/json" \
  -d '{
    "events": [
      { "event_id": "evt-001", "station_id": "S1", "amount": 100.50, "status": "approved", "created_at": "2024-01-15T10:30:00Z" },
      { "event_id": "evt-002", "station_id": "S1", "amount": 50.00, "status": "pending",  "created_at": "2024-01-15T11:00:00Z" },
      { "event_id": "evt-003", "station_id": "S2", "amount": 200.00, "status": "approved", "created_at": "2024-01-15T12:00:00Z" }
    ]
  }'

# Get station summary
curl http://localhost:3000/stations/S1/summary
```

### Swagger UI

Visit `http://localhost:3000/api` for interactive OpenAPI documentation.

---

## Docker

```bash
# Build and start all services (app + postgres)
docker compose up --build

# Or use the Makefile shortcut
make run
```

---

## Tests

Tests run against a dedicated isolated PostgreSQL database (`transfers_test` on port 5433),
completely separate from the development database.

### Using Make (all-in-one)

Starts the test DB, runs all tests, then tears down — even if tests fail:

```bash
make test
```

### Using npm (manual lifecycle)

Useful for faster iteration — start the DB once and re-run tests as many times as needed:

```bash
npm run test:db:up   # start isolated postgres-test container (port 5433)
npm test             # run all 9 e2e tests
npm run test:db:down # stop and remove the container
```

Or as a single command:

```bash
npm run test:full
```

### Test Coverage

| # | Test |
|---|------|
| 1 | Batch insert returns correct `inserted` / `duplicates` |
| 2 | Duplicate `event_id` in same batch is deduplicated |
| 3 | Duplicate across two sequential requests → no double-insert |
| 4 | Out-of-order `created_at` → same totals |
| 5 | Two **concurrent** POSTs with same `event_id` → no double-count |
| 6 | Summary: correct `events_count` + `total_approved_amount` |
| 7 | Non-approved status stored but excluded from amount |
| 8 | Missing required field → 400 with error details |
| 9 | Unknown station → zeroed-out 200 |

---

## Design Notes

### Idempotency

Implemented via `INSERT ... ON CONFLICT (event_id) DO NOTHING` at the database level. This is atomic — no application-level locking or check-then-insert races are possible. PostgreSQL's unique constraint enforces exactly-once semantics for each `event_id`.

### Concurrency

Concurrent requests inserting the same `event_id` are handled natively by PostgreSQL's unique constraint. When two transactions both attempt to insert the same `event_id`, one succeeds and the other's row is skipped — no deadlocks, no double-counting, no application coordination needed.

### Fail-fast Validation

The entire batch is rejected with HTTP 400 if any event fails validation (missing field, wrong type, etc.). This prevents partial writes from an invalid batch and makes the API contract predictable for callers.

### `events_count` vs `total_approved_amount`

- `events_count` — total number of stored events for the station, **all statuses**
- `total_approved_amount` — sum of `amount` only for events where `status = 'approved'`

This design allows callers to reconcile approvals while still auditing the full event history.

### Schema Synchronization

`synchronize: true` is used in all environments. TypeORM automatically creates and updates the schema on startup — no migrations are used.
