# WinterRescue — 3-Minute Demo Script & Judge Q&A

**Live URL:** https://main.d12na5xrfcozyl.amplifyapp.com  
**Reset before recording:** Run `API_URL=https://cil6dwgl9l.execute-api.ap-southeast-2.amazonaws.com npm run seed` (or click **Seed Delhi NCR** in the top-right of the Coordinator Console).

---

## 3-Minute Demo Script (Exact Click Path)

### 0:00 – 0:15 | Sign In (Role-Based Auth)
- **Screen:** Open https://main.d12na5xrfcozyl.amplifyapp.com (`/#/login`).
- **Click:** Under **Demo accounts (hackathon only)**, click **Use this account** on **Coordinator (`coordinator@demo.in`)**. Point out the `Asha Verma • COORDINATOR` chip in the top bar and the public **"Report an emergency"** link.

### 0:15 – 0:30 | Cold-Wave Alert Banner & Command Centre
- **Screen:** Open **Coordinator Console** (`/#/`).
- **Point out:**
  - Top red **COLD WAVE ALERT MODE: SEVERE** banner showing NDMA SACHET poll timestamp + fallback + Alert Mode selector.
  - **6 KPI tiles:** Pending Reports (`3`), Active Cases (`0`), Free Volunteers (`12/15`), Free Shelter Beds (`63H / 23A`), Blankets in Stock (`133`), SLA Breaches (`0`).
  - Footer note showing simulated Delhi NCR data and DPDP alignment.
- **Talking point:** *"WinterRescue is an AWS serverless rescue-coordination console for Delhi NCR where human and animal cold-wave cases share one engine—with strict separation between unverified reports and verified cases."*

### 0:30 – 1:15 | Submit Hindi Report -> Translation, Priority Breakdown & Dedup Merge
- **Click:** Open **Public Report (EN/HI)** (`/#/report`) on a phone or narrow browser window.
- **Click:** Tap **Fill Hindi Demo Sample (India Gate)** (or type Hindi text) and tap **Submit Rescue Report**.
  - Show the returned **Tracking Code (`WR-XXXX`)**, **English translation**, and **P0 CRITICAL** badge.
- **Click:** Switch back to **Coordinator Console** -> **Incoming Reports** tab.
  - Select the newly submitted India Gate report (`WR-XXXX`).
  - Show **Original Hindi + English Translation** side-by-side and the **7-term Priority Score Breakdown** (`life`, `vuln`, `exposure`, `weather`, `cred`, `crowd`, `age`).
  - Under **Possible Duplicate Reports (<=300m, <=3h)**, click **Merge into this** on `WR-8102` (the seeded Hindi duplicate 64m away).
  - Show that the duplicate is marked `MERGED` (never deleted), `Reporters: 2`, and the priority score rises!
- **Talking point:** *"Reports are deduplicated across languages within 300m and 3 hours, never deleted, and merged non-destructively so multi-reporter urgency pushes P0 cases to the top."*

### 1:15 – 1:45 | Verify P0 Elderly Hypothermia Case + 112 Escalation
- **Click:** In **Incoming Reports**, press **`V`** (or click **Verify & Create Case**).
- **Point out:** We automatically transition `RECEIVED -> VERIFIED`, creating a new immutable `CASE-...` with an audit timeline entry.
- **Click:** Click **Escalate to 112** on the P0 case to show the formatted emergency summary, coordinates, `tel:112` operator link, and immutable escalation audit event.

### 1:45 – 2:15 | Skill-Aware Dispatch (Rejected Candidate Explained + Backup + Bed Reserve)
- **Click:** Go back to **Incoming Reports**, select the injured dog report (`WR-8103`, Connaught Place), click **Verify & Create Case**.
- **Point out in Smart Dispatch Panel:**
  - **Filtered / Rejected Candidates:** `Aarav Sharma (VOL-01)` is the nearest volunteer (0.1km away!), **explicitly rejected with reason: `missing ANIMAL_HANDLER or VET`**.
  - **Ranked Eligible Volunteers:** `Dr. Meera Nair (VOL-02)` is #1 (`VET + ANIMAL_HANDLER`, Cost formula breakdown visible via **Explain this match**), with `Rohan Verma (VOL-03)` selected as **Backup Volunteer**.
  - Select **Friendicoes Animal Cold Clinic (`SHL-05`)** under **Reserve Shelter Bed (45m)** and **Deduct Blankets: 2**.
- **Click:** **Dispatch Volunteer with Backup**.

### 2:15 – 2:40 | SLA Timeout -> Auto-Reassign to Backup & Volunteer View
- **Click:** Switch to **Volunteer Mobile** (`/#/volunteer/VOL-02`) to show `Dr. Meera Nair` sees the `OFFERED` case with the **reporter phone hidden** until accepted and live SLA countdown.
- **Click:** Switch back to **Coordinator Console -> Active Cases** and click **Simulate timeout** (demonstrating what EventBridge Scheduler runs every 1 minute).
- **Point out:** Offer to `VOL-02` is marked `EXPIRED`, case is flagged **SLA BREACHED** (red badge), immutable event is logged, and the case **auto-reassigns to backup `VOL-03` (`Rohan Verma`)**!
- **Optional quick finish:** Open **Volunteer Mobile**, switch to `VOL-03`, click **Accept** (phone now revealed!) -> **En Route** -> **On Scene** -> **Rescued** -> **Resolved**.

### 2:40 – 3:00 | Live Map, Shelters & AWS Architecture Wrap-Up
- **Click:** Open **Live Map** tab (show P0-P3 shape+color markers, greyed-out stale volunteer `VOL-10`, shelter occupancy badges, and red cold-wave alert circle) and **Shelters & Blankets** tab (show `STALE (>4h)` and `LOW STOCK` warnings + separate human/animal capacities).
- **Closing:** Show the AWS Architecture diagram in `README.md` or AWS Console (`winterrescue-dev` API Gateway, Lambda, DynamoDB, S3, EventBridge Scheduler, Amplify Hosting).

---

## Likely Judge Questions & Answers

1. **Why isn't priority scoring using an LLM / ML model?**
   - In life-safety triage, coordinators must know *why* a case is P0 vs P2 in <10ms. Our 7-term formula is deterministic, auditable, zero-latency, and renders the exact point contribution per term.
2. **What happens if a volunteer ignores an offer in the field?**
   - Amazon EventBridge Scheduler invokes `winterrescue-scheduler-dev` every 1 minute. Expired `OFFERED` assignments are automatically marked `EXPIRED`, flagged as `slaBreached`, logged to the immutable timeline, and re-offered to the pre-selected backup volunteer (or next ranked eligible candidate).
3. **How do you handle privacy under India's DPDP Act?**
   - We design for DPDP data minimisation (never claiming legal certification): reporter phone numbers are visible only to coordinators and to an assigned volunteer *only after accepting* (`OFFERED` hides phone); public map endpoints coarsen coordinates to a ~300 m grid; photo uploads go to a private S3 bucket via presigned URLs.
4. **How did you handle AWS service limits / SCPs in the sandbox?**
   - In this account, an org SCP denies `ap-south-1`, `translate:TranslateText`, and `AWS::Serverless` macro transforms. We deployed standard CloudFormation (`template.yaml`) cleanly in `ap-southeast-2` and built `translate_service.py` to call Amazon Translate first and fall back transparently to a deterministic Hindi rescue glossary while reporting `translationSource`.
5. **How do you prevent duplicate submissions on shaky mobile networks?**
   - Public report submission requires a client `Idempotency-Key` stored as `IDEM#<key>` in DynamoDB, and case transitions enforce optimistic locking via `version`.
