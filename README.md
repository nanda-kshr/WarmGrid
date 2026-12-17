# WarmGrid

> **Winter Hacks 2026 (Blanket Run)** — A deterministic winter relief coordinator where **every blanket is accounted for at every moment**, even when volunteers race for the same stock, no-show after claiming, or a shelter's needs change mid-route.

**Live App (AWS `ap-southeast-2`):** https://m7ji90i52c.execute-api.ap-southeast-2.amazonaws.com/

---

## Problems WarmGrid Solves

1. **Double claims:** two volunteers think they have the same blankets, and one shows up to nothing.
2. **No-shows:** a volunteer reserves stock and never collects it, so it sits locked while shelters wait.
3. **Demand changes mid-route:** a shelter gets blankets from someone else, but a volunteer is still carrying the full load there.
4. **Nearest-first bias:** easy-to-reach shelters get everything, and critical ones further away get nothing.
5. **Stale information & hidden cold-wave surges:** last night's need is treated as tonight's. WarmGrid runs an in-Lambda **Ridge Regression ML Surge Forecaster** (`ml_forecaster.py`, 5-fold CV verified) over temperature, rainfall, rail/open-air exposure, and staleness to predict tonight's surge (`+units ± margin`) on unconfirmed sites.
6. **Unverified delivery:** "delivered" is ticked, but 3 of 30 blankets never arrived and nobody notices.
7. **Counting blankets, not warmth:** a thin ₹70 blanket is counted the same as a heavy wool one, so people still get cold. WarmGrid counts warmth and adds ground mats and caps/tarpaulins where needed.
8. **Some places are over-served, others invisible:** many groups hand out at the same famous spots (AIIMS, Bangla Sahib), while railway areas and outer districts, where many deaths were recorded, get almost nothing. WarmGrid cools down saturated zones and boosts missed ones.
9. **Rain and cold snaps catch NGOs off guard:** wet bedding becomes useless overnight, and relief starts only after bad news. WarmGrid reads weather alerts to pre-alert volunteers and reset wet zones.
10. **Unstructured Hinglish/Hindi field reports:** at 1 AM, caretakers and volunteers send messy radio/WhatsApp messages instead of structured forms. WarmGrid parses Hinglish/Hindi updates (`field_triage.py`) into 1-click confirmed demand or reroute proposals.

---

## Architecture

```mermaid
flowchart LR
    UI["7-Screen Night Dispatch Ledger\n(Entry · Coordinator · Zones · Kit · Volunteer · Shelter · Proof)"]
    METEO["Open-Meteo Live Delhi Weather\n(ap-southeast-2 → REPLAY fallback)"]
    APIGW["Amazon API Gateway\n(HTTP API v2)"]
    WEB["WarmGridWebFunction\n(Private S3 Proxy + Self-Hosted Fonts)"]
    S3["Private S3 Bucket\n(Compiled Vite Assets)"]
    API["WarmGridApiFunction\n(TransactWriteItems · NetworkX MCF\nRidge ML Forecaster · Hinglish Triage)"]
    EXP["WarmGridLeaseExpirerFunction\n(Deterministic 15-min Expiry)"]
    DDB["Amazon DynamoDB\n(WarmGridTable-prod · Single-Table)"]
    EB["EventBridge Scheduler\n(One-Shot Lease Schedules)"]
    CW["Amazon CloudWatch Logs\n(ConditionalCheckFailed + Audit)"]

    UI --> APIGW
    APIGW --> WEB --> S3
    APIGW --> API --> DDB
    API <--> METEO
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
6. **ML Surge Forecaster & Hinglish Field Triage:** A pure-Python **Ridge Regression** model (`ml_forecaster.py`, 5-fold cross-validated MAE/R²) predicts tonight's surge on stale/cold/rail sites, while `field_triage.py` converts messy Hinglish/Hindi radio notes (*"Okhla mein 20 mil gaye, ab sirf 10 chahiye"*) into 1-click confirmed demand/reroute proposals (leaving all DynamoDB inventory locks 100% deterministic; managed AWS Bedrock/Comprehend/Translate are disabled on this sandbox account by Organization SCP).

*(Note: Shelter locations use DUSIB-inspired Delhi coordinates; live Delhi weather comes from **Open-Meteo** with automatic `REPLAY` fallback; demand, depot stock, and volunteer telemetry are simulated.)*

---

## Screens (Night Dispatch Ledger)
- **Demo Entry (`#landing`):** 5-second judge entry, live summary strip, provenance badges, role doors.
- **Coordinator Console (`#coordinator`):** Ranked sites table with cooldown/stale chips, tonight's plan table, "Why" score breakdown + manual overrides, sticky reroute banner, and monospace event tape.
- **Zones & Weather (`#zones`):** Desaturated Delhi zone under-service map with cooldown hatching, weather strip (`LIVE`/`REPLAY`), triggers timeline (`PRE_SURGE_48H`, `RAIN_DAMAGE_RESET`), and weather simulation buttons.
- **Kit Builder Drawer:** Converts raw blanket counts into warmth units (`wool 2 kg + ground mats/tarpaulins`), blocking thin blankets below 8 °C.
- **Volunteer Phone (`#volunteer`):** Night mode, 56 px+ thumb CTAs, Hindi/English toggle, lease countdown, offline pending queue simulation, and 6-digit handoff step.
- **Shelter Phone (`#shelter`):** Paper mode, Hindi/English toggle, tonight's need stepper, urgency chips, wet-bedding toggle, and 6-digit receipt confirmation.
- **Proof Lab (`#proof`):** Pinned conservation invariant bar, 6 scenario buttons, live lease countdowns, Nearest-First vs WarmGrid benchmark, and full-width audit log.

## Stress Test (`scripts/stress_test.py`)
```zsh
.venv/bin/python scripts/stress_test.py
# Measured: 5000 concurrent claims on 100 units: 5 committed (100 units), 4995 rejected, 0 oversold (invariant_ok=True, 16.12s)
```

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
