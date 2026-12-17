# WarmGrid — Engineering Rules & Context (`agent.md`)

## Project
- **Event:** Winter Hacks (WeMakeDevs × AWS Builder Center, Dec 17–20, 2026)
- **Track / Problem Statement:** Blanket Run
- **One-Line Summary:** A deterministic winter relief coordinator where every blanket is accounted for at every moment (`available + reserved + in_transit + delivered + disputed == total_received`), even under volunteer claim races, no-shows, and mid-route shelter demand changes.

## Hard Constraints
- **AWS Only / Credit Discipline:** Maximize native AWS services only. Do **not** add any third-party hosted APIs, map tiles, or SaaS tools without pausing and asking the user first.
- **Region:** `ap-southeast-2` (Sydney — enforced by AWS Organization SCP on account `936447319169`).
- **No AI/LLM bloat in core inventory:** Deterministic DynamoDB transactions, EventBridge Scheduler leases, and NetworkX Min-Cost-Flow optimization only (skip Bedrock/SageMaker/Step Functions).
- **Honest Data Labeling:** Seed locations use Delhi DUSIB night-shelter metadata; all live demand, inventory, and volunteer movements must be clearly labeled **Simulated** in UI and docs.
- **Git & Feature-by-Feature Workflow:** Build, test, and document each feature cleanly so changes can be pushed feature-by-feature to `origin/main` (`nanda-kshr/WarmGrid`).

## Stack
- **Infra / IaC:** AWS SAM (`template.yaml`), `ap-southeast-2`
- **Backend:** Python 3.12+ (AWS Lambda), `boto3`, `networkx`, AWS Lambda Powertools / structured JSON logging to CloudWatch
- **Database:** Amazon DynamoDB (Single-Table Design, `PAY_PER_REQUEST`, `TransactWriteItems` with idempotency keys & optimistic concurrency)
- **Scheduling:** Amazon EventBridge Scheduler (15-minute pickup lease expiration; NOT DynamoDB TTL)
- **API:** Amazon API Gateway (HTTP API v2)
- **Frontend:** React + Vite + TypeScript + MapLibre GL JS pointing strictly at **Amazon Location Service** (hosted via AWS Amplify Hosting or S3 + CloudFront)

## Conservation Invariant (Must Hold After Every Operation)
For every SKU / Hub scope:
`available + reserved + in_transit + delivered + disputed == total_received`

## Testing & Verification Commands
- **Backend unit & transaction tests:** `.venv/bin/pytest tests/backend -v` (using `moto` DynamoDB mock + unit tests for solver & API handlers)
- **SAM validation & build:** `sam validate --region ap-southeast-2 && PATH="/Users/nandakishore/.local/share/uv/python/cpython-3.12-macos-aarch64-none/bin:$PATH" sam build`
- **Frontend tests:** `cd frontend && npm test`
- **Frontend build:** `cd frontend && npm run build`
