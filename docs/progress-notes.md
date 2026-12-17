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
- **Live AWS E2E Smoke Test Passed:** `GET /`, `GET /health`, `GET /state`, `POST /claims/race` (`201` + `409` conflict, invariant `180 == 180` OK), `GET /benchmark` (MCF Critical `100.0%` vs Nearest-First `0.0%`), `POST /seed` reset.
