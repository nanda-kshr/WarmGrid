# WarmGrid Build & Engineering Log

Track every feature, AWS resource, and verification step here so each milestone can be cleanly pushed to GitHub (`nanda-kshr/WarmGrid`).

## Step 1 — Environment, Docs & Cost Guardrails
- **Region locked:** `ap-south-1` (Mumbai)
- **Map provider locked:** Amazon Location Service (100% AWS native, zero third-party map tiles)
- **CLIs installed:** `aws-cli/2.44.2`, `SAM CLI 1.175.0`, Python 3.12 via `uv` for SAM packaging
- **Docs created:** `agent.md`, `docs/aws-services-and-costs.md`, `docs/architecture.md`, `docs/schema.md`, `docs/progress-notes.md`

## Step 2 — SAM Infra & Single-Table Schema (`template.yaml`)
- `WarmGridTable` (`PAY_PER_REQUEST`, PK/SK + GSI1)
- `WarmGridHttpApi` (API Gateway HTTP API v2 with CORS)
- `WarmGridApiFunction` & `WarmGridLeaseExpirerFunction` (Python 3.12, arm64, 7-day CloudWatch retention)
- `WarmGridSchedulerRole` (EventBridge Scheduler -> Lease Expirer Lambda)
- `WarmGridLocationMap` (`VectorHereExplore`) + `WarmGridLocationAPIKey` (`geo:GetMap*`)

## Steps 3 & 4 — Atomic Transactions, Leases, Reroute & Custody (`backend/src/warmgrid/`)
- `transactions.py`: `claim_stock` (5-item `TransactWriteItems` + idempotency lock), `simulate_claim_race` (`ThreadPoolExecutor` + `Barrier`), `confirm_pickup`, `expire_lease`, `update_shelter_demand`, `reroute_split` (keeps stock `IN_TRANSIT`), `deliver_assignment`, `reconcile_dispute`.
- `invariant.py`: Live `available + reserved + in_transit + delivered + disputed == total_received` + assignment cross-check.
- Verified with 6 tests in `tests/backend/test_transactions.py`.

## Step 5 — NetworkX Min-Cost-Flow Solver & HTTP API (`solver.py`, `handlers/`)
- `solver.py`: Urgency-tiered Min-Cost Flow vs Greedy Nearest-First benchmark + solver-guided mid-route reroute suggestion.
- Verified with 3 tests in `tests/backend/test_solver.py` + 3 tests in `tests/backend/test_api.py` (12/12 backend tests passing) + `sam build` verified with zero native macOS `.so` artifacts.

## Step 6 — React Control Room & Amazon Location Map (`frontend/`)
- React + Vite + TypeScript + `maplibre-gl` targeting Amazon Location Service (`ap-south-1`), with offline SVG geo-projection fallback when Location API key is unset.
- Interactive panels: Live Invariant Bar, Delhi Map, Hubs & Shelters Ledger, Concurrency Race, Leases & Custody Controls, Mid-Route Reroute Proposal, Min-Cost-Flow Benchmark, and Audit Stream.
- Verified with 3 Vitest tests + `tsc -b && vite build`.

## Step 7 — Live AWS Deployment (`ap-southeast-2`)
- **Account / Region:** `936447319169` in `ap-southeast-2` (Organization SCP restricts account to `ap-southeast-2`; CloudFront blocked pending AWS Support verification, so frontend is served from private S3 over HTTPS via `WarmGridWebFunction` on API Gateway HTTP API).
- **CI/CD OIDC Stack:** `warmgrid-github-oidc` deployed (`DeployRoleArn`: `arn:aws:iam::936447319169:role/WarmGridGitHubDeployRole`).
- **App Stack:** `warmgrid-prod` deployed cleanly.
  - **Live URL & API Endpoint:** `https://m7ji90i52c.execute-api.ap-southeast-2.amazonaws.com/`
  - **DynamoDB Table:** `WarmGridTable-prod`
  - **Amazon Location Map:** `WarmGridDelhiMap-prod` (API Key: `WarmGridMapKey-prod`)
  - **CloudWatch Log Groups:** `/aws/lambda/warmgrid-api-prod`, `/aws/lambda/warmgrid-lease-expirer-prod`, `/aws/lambda/warmgrid-web-prod`
## Step 8 — 5-Screen Role-Based UI & Custody Verification
- **Backend Upgrades:** Added 6-digit shelter handoff codes (`/assignments/{id}/verify`), priority score breakdowns (`score_shelters`), `OPEN_PICKUP` seed & approved plans (`/allocate`, `/allocate/approve`), mandatory-reason overrides (`/override`), `CLAIM_REJECTED` audit events, and 1-click `/ops/scenario/{noshow|demand-change|partial-delivery}` endpoints.
- **5 Screens Built:**
  - Screen 0 (`LandingScreen`): 5-second judge entry, data provenance badges, Reset Demo, links to all 4 role views.
  - Screen 4 (`OpsProofScreen`): Conservation invariant bar, 5 scenario buttons, explicit result cards, live audit stream (red rejected rows), ticking lease timers, and benchmark chart.
  - Screen 2 (`VolunteerScreen`): Mobile-first States A–F (open pickups, lease countdown, collect, in-transit handoff, claim conflict, lease expired, reroute acknowledge).
  - Screen 1 (`CoordinatorScreen`): Priority-sorted shelter list with stale flags, depot cards, Amazon Location map, Min-Cost-Flow plan generator/approver, manual override with reason, and "Why" breakdown panel.
  - Screen 3 (`ShelterScreen`): Tonight's need stepper + urgency + cold exposure toggle, 6-digit receipt verification with partial-delivery dispute banner.
- **Tests & Docs:** 14/14 backend tests, 3/3 frontend tests, `README.md` with Mermaid architecture diagram.

## Step 9 — Night Dispatch Ledger Redesign, Weather Triggers, Kit Builder & Stress Test
- **Design System:** Paper (`#F4EFE6`) for Coordinator/Zones/Kit/Shelter; Night (`#14161A`) for Demo Entry/Volunteer/Proof Lab; single Ember accent (`#D9531E`); self-hosted `Barlow Condensed`, `IBM Plex Sans`, and `JetBrains Mono` (`tabular-nums`); zero gradients/shadows/icon circles/emoji.
## Step 10 — ML Demand Surge Forecaster & Hinglish Field Triage
- **AWS AI SCP Check:** Verified `Bedrock Converse` (`ValidationException: Operation not allowed`) and `Translate`/`Comprehend` (`AccessDeniedException` under SCP `p-n4l69bq0`) are blocked on account `936447319169`.
- **Delivered In-Lambda ($0 cost, zero SCP conflict):**
  - `ml_forecaster.py`: Pure-Python Ridge Regression with 5-fold CV (`cv_mae_units`, `cv_r2`) predicting cold-wave/rain/staleness surge per site (`GET /ml/forecast` & inside `GET /state`).
  - `field_triage.py`: Hinglish/Hindi radio note parser (`POST /triage/parse`) outputting 1-click confirmed Coordinator updates.
  - Updated `CoordinatorScreen`, `ProofLabScreen`, and `README.md` Mermaid architecture diagram.

- **Step 11 — Role-First Guided UX Simplification:**
  - Added shared `RoleGuideBanner` component displaying plain-English **Who / Why / Next step** context and sequential step navigation (`1 · Coordinator` → `2 · Volunteer` → `3 · Shelter` → `4 · Judge Proof Lab`) across all operational screens.
  - Added plain-English role cards on `LandingScreen`, tucked secondary Coordinator panels (`Hinglish / Hindi Field Radio`, `Manual override`, `Live System Log`) behind disclosure toggles, and added 1-line scenario explanations in `ProofLabScreen`.
