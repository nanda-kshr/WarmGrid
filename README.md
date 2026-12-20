# WinterRescue

Cold-wave rescue-coordination console for NGOs operating across **Delhi NCR**, built on AWS serverless infrastructure. Human and animal winter rescue cases share one unified triage, dispatch, shelter, and audit engine.

**Core principle:** `REPORT` &ne; `CASE` &ne; `ASSIGNMENT` &ne; `OUTCOME`. A public report is an unverified claim; a case is created only after coordinator verification and is tracked through a strictly validated, event-sourced state machine.

**Live Demo URLs (deployed in `ap-southeast-2`):**
- **Frontend (AWS Amplify Hosting):** https://main.d12na5xrfcozyl.amplifyapp.com
  - Coordinator Console: `/#/`
  - Public Report Form (English + हिन्दी): `/#/report`
  - Volunteer Mobile View: `/#/volunteer/VOL-02`
- **Backend API (Amazon API Gateway HTTP API):** https://cil6dwgl9l.execute-api.ap-southeast-2.amazonaws.com

---

## Problem & Who It's For
During severe North Indian cold waves (3–5 °C overnight), NGOs and animal rescue volunteers receive fragmented calls, WhatsApp messages, and Hindi/English public reports. Without deduplication, explainable triage, skill-aware dispatch, and shelter bed tracking, duplicate reports waste volunteer trips while hypothermic elderly people or injured street animals wait.

**WinterRescue** equips:
1. **Members of the public** with a mobile-friendly Hindi + English report page (map pin / GPS, optional photo, optional phone, tracking code).
2. **NGO coordinators** with a responsive CREAM-themed Command Centre (with Home analytics graphs), priority queue, explainable scoring/dispatch, SLA timeout auto-reassignment, shelter bed reservation, and blanket inventory.
3. **Field volunteers** with a lightweight mobile status app (Accept/Decline offers, En route / On scene / Rescued / Handed over / Resolved, live location updates).

---

## AWS Architecture

```mermaid
flowchart LR
  Public["Public Mobile Browser<br/>(EN / हिन्दी)"] -->|HTTPS| Amplify["AWS Amplify Hosting<br/>(React + Vite + Tailwind)"]
  Coord["NGO Coordinator &<br/>Volunteer Browsers"] -->|HTTPS| Amplify
  Amplify -->|REST / JSON + Idempotency-Key| APIGW["Amazon API Gateway<br/>(HTTP API)"]
  Public -->|Presigned PUT Photo| S3["Amazon S3<br/>(Private Photo Bucket)"]
  APIGW --> ApiFn["AWS Lambda (Python 3.12, arm64)<br/>winterrescue-api-dev"]
  ApiFn -->|Single-table CRUD + GSI1| DDB["Amazon DynamoDB<br/>(winterrescue-dev)"]
  ApiFn -->|Presign PUT / GET| S3
  ApiFn -->|DetectLabels on S3 Photo| Rekog["Amazon Rekognition<br/>(No Face Biometrics)"]
  ApiFn -->|TranslateText + Glossary Fallback| Translate["Amazon Translate"]
  EB1["Amazon EventBridge Scheduler<br/>(rate: 1 minute)"] -->|sla_sweep| SchedFn["AWS Lambda<br/>winterrescue-scheduler-dev"]
  EB2["Amazon EventBridge Scheduler<br/>(rate: 10 minutes)"] -->|sachet_poll| SchedFn
  SchedFn --> DDB
  SchedFn -->|HTTPS RSS Poll + CAP Fallback| SACHET["NDMA SACHET Public RSS"]
```

### Why Each AWS Service Is Used
- **AWS Amplify Hosting**: Zero-server HTTPS hosting for the React/Vite SPA with instant deployments.
- **Amazon API Gateway (HTTP API)**: Low-latency, low-cost serverless HTTP routing with strict CORS locked to the Amplify domain and `localhost`.
- **AWS Lambda (Python 3.12, arm64)**: Stateless API router and scheduled worker; scales to zero with pay-per-request pricing.
- **Amazon DynamoDB**: Single-table store (`PK`/`SK` + `GSI1` on status/priority) with conditional optimistic locking (`version`) and immutable `EVENT#` audit logs.
- **Amazon S3**: Private bucket for optional incident photos using time-limited presigned PUT/GET URLs (no public ACLs).
- **Amazon Rekognition (`DetectLabels`)**: Extracts scene/subject labels (`Person`, `Dog`, `Cat`, `Cow`, `Blanket`, etc.) from uploaded S3 photos to flag category mismatches and boost visual duplicate detection via label overlap (no face biometrics stored).
- **Amazon Translate**: Translates Hindi/Devanagari reports to English while storing both original and translated text (with a deterministic rescue-glossary fallback if blocked by an account SCP or offline).
- **Amazon EventBridge Scheduler**: Triggers `winterrescue-scheduler-dev` every 1 minute for SLA offer timeouts + 45-minute bed reservation expiry, and every 10 minutes to poll the NDMA SACHET RSS feed.

---

## Core Algorithms & Formulas

### 1. Explainable Priority Score (0–100)
$$P = 100 \cdot \text{clip}\big(0.30\cdot \text{Life} + 0.20\cdot \text{Vuln} + 0.15\cdot \text{Exposure} + 0.15\cdot \text{Weather} + 0.08\cdot \text{Cred} + 0.07\cdot \text{Crowd} + 0.05\cdot \text{Age},\ 0,\ 1\big)$$

- **Bands:** `P0 >= 75` (CRITICAL, red triangle), `P1 55–74` (HIGH, orange diamond), `P2 35–54` (MEDIUM, amber circle), `P3 < 35` (LOW, blue ring).
- **Life:** unconscious/hypothermic `1.0`, immobile `0.8`, injured `0.7`, shivering/exposed `0.5`, enquiry `0.2`.
- **Vuln:** elderly/child/disabled `1.0`, injured or newborn animal `0.8`, adult `0.5`, healthy animal `0.4`.
- **Exposure:** $1 - e^{-\text{hours}/6}$.
- **Weather:** Severe Cold Wave `1.0`, Orange `0.75`, Yellow `0.45`, else `0.1`.
- **Cred:** `0.35` (has photo) + `0.35` (phone given) + `0.30` (reporter not flagged).
- **Crowd:** $\min\big(1,\ (n_{\text{reporters}} - 1) / 4\big)$.
- **Age:** $\min\big(1,\ \text{minutes\_waiting} / \text{SLA\_minutes}\big)$.

Every report/case stores and renders the full 7-term breakdown.

### 2. Duplicate Detection & Non-Destructive Merge
New reports are compared against open reports/cases within **300 m** (Haversine distance) and **3 hours**, with matching **subject type** (`PERSON` vs `ANIMAL`), using any of three signals:
1. **Text overlap:** Normalized English token Jaccard similarity $\ge 0.15$.
2. **Perceptual image hash (`dHash`):** 64-bit client-side canvas hash (`9×8` grayscale diff); Hamming similarity $\ge 0.78$ ($\le 14/64$ bits different) flags a **`visual-dhash`** match even when text differs.
3. **Amazon Rekognition label overlap:** Label Jaccard similarity $\ge 0.50$ flags a **`rekognition-labels`** match.

Matches are surfaced as `possible duplicate`; clicking **Merge** marks the duplicate `MERGED` (never deleted), increments `n_reporters`, and immediately re-scores priority.

### 3. Skill-Aware Dispatch & Match Explanation
**Hard filters:** `verified == true`, `status == "AVAILABLE"`, and required skill (`PERSON_COLD` &rarr; `FIRST_AID`; `ANIMAL_INJURED`/`ANIMAL_COLD` &rarr; `ANIMAL_HANDLER` or `VET`). Every filtered-out volunteer is displayed with the exact rejection reason (e.g., `missing ANIMAL_HANDLER or VET`).

Eligible candidates are ranked by lowest cost:
$$\text{Cost} = 0.35\cdot \text{ETA}_{\text{norm}} + 0.25\cdot (1 - \text{skill\_fit}) + 0.15\cdot \text{load} + 0.15\cdot (1 - \text{reliability}) + 0.10\cdot \text{fatigue}$$
where $\text{ETA} = \max\big(2,\ \frac{\text{distance\_km}}{25} \cdot 60\big)$ minutes.

### 4. Case State Machine & Audit Trail
`RECEIVED` &rarr; `VERIFIED` &rarr; `OFFERED` &rarr; `ASSIGNED` &rarr; `EN_ROUTE` &rarr; `ON_SCENE` &rarr; `RESCUED` &rarr; (`TRANSPORTING` &rarr; `HANDED_OVER`) &rarr; `RESOLVED` &rarr; `CLOSED` (plus `REJECTED` with mandatory reason). Every transition is server-validated with optimistic locking (`version`) and writes an immutable `EVENT#` item (`who`, `when`, `from`, `to`, `reason`).

---

## Authentication & Demo Accounts
All console, dispatch, volunteer, and shelter API routes require a **JWT HS256 Bearer token** (12h expiry, signed with the `JWT_SECRET` environment variable / CloudFormation `NoEcho` parameter, never committed). Passwords are hashed with **PBKDF2-HMAC-SHA256** (120,000 iterations). `/auth/login` enforces per-IP rate limiting (10 attempts/minute).

**Public (no login required):** `GET /health`, `POST /auth/login`, `POST /reports`, `GET /reports/track/:code`, `POST /photos/presign`, `GET /dashboard?public=1`.

**Role-based access control (server-enforced):**
- `COORDINATOR` / `SENIOR`: full access (reports, cases, dispatch, seed, demo scenario, simulate timeout, alert mode).
- `VOLUNTEER`: scoped to their own `volunteerId` from the JWT; reporter phone hidden while `OFFERED` and revealed only after `ACCEPT`.
- `SHELTER`: scoped to their own `shelterId` from the JWT.

| Role | Name | Email | Linked Entity | Password (hackathon demo) |
| --- | --- | --- | --- | --- |
| `COORDINATOR` | Asha Verma | `coordinator@demo.in` | Full console | `Demo@123` |
| `SENIOR` | Rohit Mehra | `senior@demo.in` | Full console | `Demo@123` |
| `VOLUNTEER` | Priya Sharma (First aid) | `vol01@demo.in` | `VOL-01` | `Demo@123` |
| `VOLUNTEER` | Imran Khan (Animal handler/Vet) | `vol02@demo.in` | `VOL-02` | `Demo@123` |
| `VOLUNTEER` | Neha Gupta (Fatigued) | `vol03@demo.in` | `VOL-03` | `Demo@123` |
| `VOLUNTEER` | Volunteers 04–15 | `vol04@demo.in` .. `vol15@demo.in` | `VOL-04` .. `VOL-15` | `Demo@123` |
| `SHELTER` | Shelter Staff 1–6 | `shelter1@demo.in` .. `shelter6@demo.in` | `SHL-01` .. `SHL-06` | `Demo@123` |

*(Re-seeding preserves `USER#` items so a signed-in coordinator is never logged out mid-demo.)*

### Setting `JWT_SECRET`
Pass `JwtSecret` as a CloudFormation/SAM parameter override at deploy time (never commit it):
```bash
JWT_SECRET=$(python3 -c "import secrets; print(secrets.token_urlsafe(32))")
aws cloudformation deploy --parameter-overrides JwtSecret="$JWT_SECRET" ...
```

---

## Privacy & Data Minimisation
- Designed for **India's DPDP Act alignment** (data minimisation & purpose limitation; not a legal compliance certification):
  - Coordinator sees reporter phone for verification.
  - Field volunteers see reporter phone **only after accepting** an assignment (`OFFERED` hides phone).
  - Public map/tracking endpoints coarsen coordinates to a ~300 m grid (`round(lat, 3)`).

---

## What Is Real vs Simulated
- **Real (Live AWS):** API Gateway HTTP API, Lambda functions, DynamoDB persistence (`winterrescue-dev`), S3 presigned photo uploads, Amazon Rekognition `DetectLabels`, EventBridge 1-min SLA sweep & 10-min SACHET poll schedules, Amplify Hosting, live NDMA SACHET RSS parsing, Leaflet + Esri World Light Gray routes-only basemap (no API key), client-side perceptual `dHash`, HS256 JWT auth + RBAC, and all scoring/dedup/matching/state-machine logic.
- **Simulated / Fallback:**
  - Seeded Delhi NCR dataset (`15` volunteers, `6` shelters, `20` closed historical cases, `3` open reports, `1` cached CAP alert) is simulated and clearly labeled in the UI footer and `simulated: true` flag.
  - `112` escalation prepares a verified dispatch summary + `tel:112` link for manual operator dialing (no automated 112 CAD integration claimed).
  - In AWS account `936447319169`, an Organizations SCP denies `translate:TranslateText`; `translate_service.py` invokes Amazon Translate first and transparently falls back to a deterministic Hindi rescue-glossary translator (`translationSource: "fallback-glossary (AccessDeniedException)"`).

---

## Running Locally

### Prerequisites
- Python 3.12+
- Node.js 20+ & npm

### 1. Start Local Backend API (zero Docker needed)
```bash
python3.12 backend/local_server.py
# Runs on http://127.0.0.1:8000 and auto-seeds Delhi NCR data
```

### 2. Start Frontend
```bash
cd frontend
npm install
npm run dev
# Opens http://localhost:5173
```

### 3. Seed & Demo Scenario Commands
```bash
npm run seed
npm run demo:run
# Against deployed AWS API:
API_URL=https://cil6dwgl9l.execute-api.ap-southeast-2.amazonaws.com npm run seed
API_URL=https://cil6dwgl9l.execute-api.ap-southeast-2.amazonaws.com npm run demo:run
```

### 4. Run Tests
```bash
npm run test:backend
npm run test:frontend
npm run build:frontend
```

---

## Deploying to AWS
```bash
aws cloudformation package \
  --template-file template.yaml \
  --s3-bucket <YOUR_DEPLOY_BUCKET> \
  --region ap-southeast-2 \
  --output-template-file /tmp/winterrescue-packaged.yaml

aws cloudformation deploy \
  --template-file /tmp/winterrescue-packaged.yaml \
  --stack-name winterrescue-dev \
  --region ap-southeast-2 \
  --capabilities CAPABILITY_IAM CAPABILITY_NAMED_IAM
```
*(Or `sam build && sam deploy --guided` in standard accounts without Organizations `aws:transform/Serverless-2016-09-09` SCP restrictions.)*

---

## Known Limitations & Production Roadmap
- **Known Limitations:** Hackathon HS256 JWT auth with public demo accounts instead of Amazon Cognito; `COORDINATOR` and `SENIOR` currently share the same permissions; SACHET RSS occasionally lacks active Delhi cold-wave CAP entries and falls back to cached CAP + manual Alert Mode toggle; `translate:TranslateText` blocked by current sandbox SCP.
- **Production Roadmap:**
  1. DLT-registered SMS & WhatsApp Business API notifications via Amazon SNS / Pinpoint.
  2. Offline-first PWA with IndexedDB report queuing for low-connectivity winter nights.
  3. Amazon Cognito user pools with MFA, password reset, and RBAC replacing the hackathon HS256 JWT auth.
  4. Formal 112 ERSS CAD webhook/integration and DPDP Act legal review.
