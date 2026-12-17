# AWS Services & Cost Guardrails

Region: **`ap-southeast-2` (Sydney)** *(enforced by AWS Organization SCP on the sandbox account)*  
Goal: Production-grade AWS architecture costing **< $2 total** across the entire 4-day hackathon (covered easily by AWS Free Tier + $100/$200 credits).

## Services Used (100% AWS Native)

| AWS Service | Role in WarmGrid | Free Tier / Credit Cost Guardrail |
| :--- | :--- | :--- |
| **Amazon DynamoDB** | Single-table store (`WarmGridTable`) using `TransactWriteItems`, idempotency keys, conditional writes, and audit log items | `PAY_PER_REQUEST` (on-demand); zero idle cost; hackathon traffic < $0.05 |
| **AWS Lambda** | Python 3.12 API handlers (`claim`, `pickup`, `reroute`, `deliver`, `reconcile`, `optimize`, `benchmark`, `audit`, `seed`) + `lease_expirer` | 1M requests + 400,000 GB-sec/mo Free Tier; $0 |
| **Amazon API Gateway (HTTP API)** | Low-latency REST endpoints with CORS for frontend | HTTP API v2 (~70% cheaper than REST API); 1M calls/mo Free Tier |
| **Amazon EventBridge Scheduler** | Deterministic one-shot 15-min pickup lease expiration (`at(...)` schedule targeting `lease_expirer` Lambda, `ActionAfterCompletion: DELETE`) | 14M invocations/mo Free Tier; auto-delete prevents schedule clutter |
| **Amazon CloudWatch Logs** | Structured JSON logs showing `TransactionCanceledException` (`ConditionalCheckFailed`), lease expiries, reroutes, and invariant checks | 5 GB ingestion Free Tier; set `RetentionInDays: 7` on all LogGroups |
| **Amazon Location Service** | Native AWS Map resource (`WarmGridDelhiMap`) + API Key scoped strictly to `geo:GetMap*` for Delhi-NCR shelter & route visualization | ~$0.04 per 1,000 tiles; cache aggressively; restrict API key referrers |
| **Amazon S3 + API Gateway Static Proxy** | Hosts compiled React/Vite frontend privately in S3 and serves over HTTPS via `WarmGridHttpApi` (`GET /`, `/assets/*`) — zero public buckets, avoids CloudFront verification gate | 5 GB S3 + 1M HTTP API Free Tier; ~$0 |
| **GitHub Actions (AWS OIDC)** | Runs CI tests (`ci.yml`) and deploys SAM + S3/CloudFront (`deploy.yml`) with zero static IAM keys | Free on public repos |
| **AWS SAM (Open-Source CLI)** | IaC deployment (`template.yaml`) + local build/validation | Free open-source AWS tool |

## Services Intentionally Excluded (Cost & Complexity Discipline)
- **No NAT Gateway / VPC** (~$32/mo fixed burn avoided; Lambda talks directly to DynamoDB/EventBridge/CloudWatch over AWS HTTPS endpoints)
- **No RDS / ElastiCache / OpenSearch domains** (no hourly idle compute burn)
- **No Bedrock / SageMaker / Comprehend / Translate** (Bedrock `Converse` returned `ValidationException: Operation not allowed` and Translate/Comprehend returned SCP `AccessDeniedException` under `p-n4l69bq0`; in-Lambda pure-Python Ridge Regression ML and deterministic Hinglish NLP run inside `WarmGridApiFunction` at $0 extra cost while keeping `TransactWriteItems` 100% deterministic)
- **No DynamoDB TTL for Leases** (TTL deletion is asynchronous and can lag up to 48 hours; EventBridge Scheduler enforces deterministic expiry)

## Third-Party Policy
- **Approved External Feed (1 only):** **Open-Meteo** (`api.open-meteo.com`, free open-access API, zero API key, zero billing) for live New Delhi temperature/rainfall (`LIVE` mode), with automatic deterministic fallback to `REPLAY` mode if unreachable.
- **No other third-party APIs or SaaS** (no Mapbox, Google Maps, OpenStreetMap tiles, Firebase, Auth0, or hosted DBs).
