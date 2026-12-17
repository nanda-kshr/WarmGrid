# WarmGrid Architecture & State Machine

## Core Problem Solved
Volunteer winter blanket drives fail in three real-world ways:
1. **Race conditions:** Two volunteers claim the same remaining warehouse bundle simultaneously.
2. **Abandoned pickups:** A volunteer claims stock and never shows up, silently freezing inventory.
3. **Mid-route demand shifts & custody leaks:** A shelter receives supplies externally mid-route, or dispatched quantities don't match what was physically handed over.

WarmGrid enforces a **strict conservation invariant** across all states:

```text
available + reserved + in_transit + delivered + disputed == total_received
```

## Assignment Lifecycle State Machine

```text
[HUB: available]
       │
       │  POST /claims (DynamoDB TransactWriteItems + Idempotency Key)
       │  + EventBridge one-shot schedule (+15 min, or configurable demo lease)
       ▼
   RESERVED ──(lease expires while still RESERVED)──► EXPIRED (returns to HUB: available)
       │
       │  POST /assignments/{id}/pickup
       ▼
  IN_TRANSIT ──(shelter demand drops mid-route)──► SPLIT / REROUTED
       │                                           (Leg A reduced, Leg B created for urgent shelter;
       │                                            total in_transit unchanged, never returns to warehouse)
       │
       │  POST /assignments/{id}/deliver (received_qty vs dispatched_qty)
       ├──(received == dispatched)──► DELIVERED
       └──(received < dispatched)───► PARTIAL_DISPUTED (received -> delivered, delta -> disputed)
                                           │
                                           │  POST /disputes/{id}/reconcile
                                           ▼
                                      RECONCILED (recovered -> available/delivered, or written_off tracked)
```

## Optimization Engine (`networkx.min_cost_flow`)
- **Problem:** Nearest-first starves far, high-severity shelters when central hubs have scarce stock.
- **Model:** Directed min-cost flow network:
  - `SOURCE -> HUB` (capacity = `hub.available`)
  - `HUB -> SHELTER` (edge cost = `distance_km * distance_weight`)
  - `SHELTER -> SINK` (capacity = `shelter.unmet_demand`)
  - `SOURCE -> UNMET_BYPASS -> SHELTER -> SINK` (high penalty cost tiered by `urgency`: `CRITICAL=10000`, `HIGH=2000`, `MEDIUM=500`)
- **Benchmark:** Runs both `Nearest-First Greedy` and `WarmGrid Min-Cost Flow` on the exact same Delhi shelter graph and outputs real measured `critical_fulfillment_pct`, `total_fulfilled_pct`, and `avg_distance_km`.
