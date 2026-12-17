# DynamoDB Single-Table Schema (`WarmGridTable`)

**Table Name:** `WarmGridTable`  
**Billing Mode:** `PAY_PER_REQUEST` (on-demand)  
**Primary Key:** `PK` (String), `SK` (String)  
**GSI1:** `GSI1PK` (String), `GSI1SK` (String) — query assignments by status/volunteer/shelter, and query audit events chronologically.

## Entity Key Patterns

| Entity | `PK` | `SK` | Key Attributes | `GSI1PK` | `GSI1SK` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Hub Inventory** | `HUB#<hub_id>` | `SKU#<sku>` | `name`, `lat`, `lon`, `total_received`, `available`, `reserved`, `in_transit`, `delivered`, `disputed`, `version` | `ENTITY#HUB` | `HUB#<hub_id>#SKU#<sku>` |
| **Shelter** | `SHELTER#<shelter_id>` | `SKU#<sku>` | `name`, `zone`, `lat`, `lon`, `urgency` (`CRITICAL`/`HIGH`/`MEDIUM`), `demand_total`, `demand_reserved`, `demand_delivered`, `is_simulated`, `version` | `ENTITY#SHELTER` | `URGENCY#<tier>#SHELTER#<shelter_id>` |
| **Assignment** | `ASSIGN#<assign_id>` | `META` | `volunteer_id`, `hub_id`, `shelter_id`, `sku`, `qty`, `delivered_qty`, `disputed_qty`, `status` (`RESERVED`/`IN_TRANSIT`/`REROUTED`/`EXPIRED`/`DELIVERED`/`PARTIAL_DISPUTED`/`RECONCILED`), `parent_assignment_id`, `lease_expires_at`, `schedule_name`, `version`, `created_at`, `updated_at` | `STATUS#<status>` | `<created_at>#<assign_id>` |
| **Idempotency** | `IDEMP#<key>` | `LOCK` | `operation`, `assignment_id`, `result_snapshot`, `created_at` | — | — |
| **Audit Event** | `AUDIT#GLOBAL` | `<iso_ts>#<event_id>` | `event_type`, `actor`, `assignment_id`, `hub_id`, `shelter_id`, `sku`, `qty`, `details`, `invariant_ok` | `AUDIT#ASSIGN#<assign_id>` | `<iso_ts>#<event_id>` |

## Transactional Patterns

### 1. Atomic Claim (`POST /claims`)
Single `TransactWriteItems` call:
1. `Put` `IDEMP#<idempotency_key>` with `attribute_not_exists(PK)` (prevents duplicate client retries).
2. `Update` `HUB#<hub_id>` / `SKU#<sku>`:
   - `SET available = available - :qty, reserved = reserved + :qty, version = version + :one`
   - `ConditionExpression: available >= :qty AND version = :hub_version`
3. `Update` `SHELTER#<shelter_id>` / `SKU#<sku>`:
   - `SET demand_reserved = demand_reserved + :qty, version = version + :one`
   - `ConditionExpression: (demand_total - demand_reserved - demand_delivered) >= :qty AND version = :shelter_version`
4. `Put` `ASSIGN#<assign_id>` (`status = RESERVED`, `lease_expires_at`, `version = 1`).
5. `Put` `AUDIT#GLOBAL` (`CLAIM_CREATED`).

When two volunteers race for the last 20 blankets, the second request fails with `TransactionCanceledException` (`ConditionalCheckFailed`) — logged cleanly to CloudWatch and returned as HTTP `409 Conflict` with structured reason.

### 2. Pickup (`POST /assignments/{id}/pickup`)
Single `TransactWriteItems` call:
1. `Update` `ASSIGN#<id>` (`RESERVED -> IN_TRANSIT`, `ConditionExpression: status = :reserved AND lease_expires_at > :now AND version = :v`).
2. `Update` `HUB#<hub_id>` (`SET reserved = reserved - :qty, in_transit = in_transit + :qty, version = version + :one`).
3. `Put` `AUDIT#GLOBAL` (`PICKUP_CONFIRMED`).

### 3. Lease Expiry (`lease_expirer` Lambda via EventBridge Scheduler)
Single `TransactWriteItems` call:
1. `Update` `ASSIGN#<id>` (`RESERVED -> EXPIRED`, `ConditionExpression: status = :reserved AND version = :v`).
   - If volunteer already picked up (`IN_TRANSIT`), transaction aborts safely as a no-op!
2. `Update` `HUB#<hub_id>` (`SET reserved = reserved - :qty, available = available + :qty`).
3. `Update` `SHELTER#<shelter_id>` (`SET demand_reserved = demand_reserved - :qty`).
4. `Put` `AUDIT#GLOBAL` (`LEASE_EXPIRED`).

### 4. Mid-Route Split Reroute (`POST /assignments/{id}/reroute`)
Suppose `IN_TRANSIT` assignment for `qty = 50` to Shelter A needs `keep_qty = 20` on A and `reroute_qty = 30` to Shelter B:
1. `Update` `ASSIGN#<id>` (`SET qty = :keep_qty, status = :rerouted_or_in_transit, version = version + :one`, `ConditionExpression: status = :in_transit AND qty = :orig_qty AND version = :v`).
2. `Update` `SHELTER#<A>` (`SET demand_reserved = demand_reserved - :reroute_qty`).
3. `Update` `SHELTER#<B>` (`SET demand_reserved = demand_reserved + :reroute_qty`, `ConditionExpression: (demand_total - demand_reserved - demand_delivered) >= :reroute_qty`).
4. `Put` `ASSIGN#<new_id>` (`status = IN_TRANSIT`, `qty = :reroute_qty`, `parent_assignment_id = <id>`).
5. `Put` `AUDIT#GLOBAL` (`MID_ROUTE_REROUTED`).
- Notice `HUB.in_transit` does **not** change (`20 + 30 = 50`), and stock never goes back to `available`.

### 5. Delivery & Custody Reconciliation
- `deliver(received_qty <= qty)`:
  - `disputed = qty - received_qty`
  - `HUB`: `in_transit -= qty`, `delivered += received_qty`, `disputed += disputed`
  - `SHELTER`: `demand_reserved -= qty`, `demand_delivered += received_qty`
  - `ASSIGN`: `DELIVERED` if `disputed == 0`, else `PARTIAL_DISPUTED`.
- `reconcile(recovered_qty)`:
  - Resolves `disputed_qty` (`recovered_qty` returned to `HUB.available` or marked delivered; remainder tracked cleanly in custody audit so conservation holds). Wait: if blankets are lost/damaged permanently, to preserve `available + reserved + in_transit + delivered + disputed == total_received`, disputed/written-off items stay tracked in `disputed` (or a `written_off` ledger field shown alongside `disputed`). We will support `action = RETURN_TO_HUB | CONFIRM_DELIVERED | WRITE_OFF_CONFIRMED` and include `written_off` explicitly if written off, or keep `disputed` reconciled with explicit resolution status! Let's keep the exact top-level invariant clean: `available + reserved + in_transit + delivered + disputed == total_received`, where `RECONCILED_RETURN` moves `disputed -> available` and `RECONCILED_DELIVERED` moves `disputed -> delivered`, while unrecovered loss stays audited as `LOSS_CONFIRMED` (counted under `disputed`/reconciled loss bucket or `written_off` clearly displayed).
