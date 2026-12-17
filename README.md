# WarmGrid

> **Winter Hacks 2026 (Blanket Run)** — A deterministic winter relief coordinator where **every blanket is accounted for at every moment**, even when volunteers race for the same stock, no-show after claiming, or a shelter's needs change mid-route.

**Live App (AWS `ap-southeast-2`):** https://m7ji90i52c.execute-api.ap-southeast-2.amazonaws.com/

---

## Architecture

```mermaid
flowchart LR
    UI["5-Screen React Control Room\n(Landing · Ops · Coordinator · Volunteer · Shelter)"]
    MAP["Amazon Location Service\n(WarmGridDelhiMap-prod)"]
    APIGW["Amazon API Gateway\n(HTTP API v2)"]
    WEB["WarmGridWebFunction\n(Private S3 Proxy)"]
    S3["Private S3 Bucket\n(Compiled Vite Assets)"]
    API["WarmGridApiFunction\n(Transactions + NetworkX Solver)"]
    EXP["WarmGridLeaseExpirerFunction"]
    DDB["Amazon DynamoDB\n(WarmGridTable-prod · Single-Table)"]
    EB["EventBridge Scheduler\n(15-min Pickup Leases)"]
    CW["Amazon CloudWatch Logs\n(ConditionalCheckFailed + Audit)"]

    UI --> MAP
    UI --> APIGW
    APIGW --> WEB --> S3
    APIGW --> API --> DDB
    API --> EB --> EXP --> DDB
    API --> CW
    EXP --> CW
```

## Conservation Invariant

Every state transition checks and preserves:

```text
available + reserved + in_transit + delivered + disputed == total_received
```

Plus a live cross-check asserting `sum(RESERVED assignments) == hub.reserved` and `sum(IN_TRANSIT assignments) == hub.in_transit`.

## What Makes It Different
1. **Atomic Concurrency (`TransactWriteItems`):** Simultaneous volunteer claims race on optimistic versions + idempotency locks (`attribute_not_exists(PK)`). One succeeds (`201`), the loser receives `409 Conflict` (`TransactionCanceledException` logged to CloudWatch and visible in the Live Event Log).
2. **Deterministic Lease Recovery (EventBridge Scheduler):** Unclaimed reservations expire deterministically after 15 minutes (never DynamoDB TTL, which lags up to ~48h). Already-collected pickups ignore stale expiry events safely.
3. **Mid-Route Split Rerouting:** When a shelter's demand drops while a volunteer is `IN_TRANSIT`, WarmGrid atomically splits the assignment to divert excess blankets directly to an urgent shelter while keeping inventory `IN_TRANSIT`.
4. **6-Digit Chain of Custody:** Partial deliveries (`30` sent, `27` received) mark the `3` missing blankets `PARTIAL_DISPUTED` until reconciled back to hub or confirmed delivered.
5. **Urgency-Tiered Min-Cost Flow vs. Nearest-First:** Benchmarked live on Delhi DUSIB shelter coordinates (`100%` critical demand fulfilled vs `0%` under greedy nearest-first scarcity).

*(Note: Shelter locations use DUSIB-inspired Delhi coordinates; all demand, inventory, and volunteer telemetry are simulated.)*

---

## Run Tests & Benchmark Locally

### Backend (Python 3.12+ & `moto`)
```zsh
.venv/bin/pytest tests/backend -v
```

### Frontend (Vitest + Vite)
```zsh
cd frontend && npm test && npm run build
```

### SAM Validation & Build
```zsh
sam validate --region ap-southeast-2 && sam build
```
