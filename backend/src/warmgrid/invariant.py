"""Live conservation-of-mass invariant auditor across hubs and assignments."""

from .config import DEFAULT_SKU, STATUS_IN_TRANSIT, STATUS_RESERVED
from .db import query_gsi1


def compute_invariant_report(table=None, sku: str = DEFAULT_SKU) -> dict:
    """Verify conservation invariant:
    available + reserved + in_transit + delivered + disputed == total_received
    and cross-check hub buckets against active assignment records.
    """
    hubs = [h for h in query_gsi1("ENTITY#HUB", table=table) if h.get("sku") == sku]
    reserved_assigns = query_gsi1(f"STATUS#{STATUS_RESERVED}", table=table)
    transit_assigns = query_gsi1(f"STATUS#{STATUS_IN_TRANSIT}", table=table)

    totals = {
        "total_received": 0,
        "available": 0,
        "reserved": 0,
        "in_transit": 0,
        "delivered": 0,
        "disputed": 0,
    }
    per_hub = []

    for h in hubs:
        avail = int(h.get("available", 0))
        res = int(h.get("reserved", 0))
        transit = int(h.get("in_transit", 0))
        deliv = int(h.get("delivered", 0))
        disp = int(h.get("disputed", 0))
        total = int(h.get("total_received", 0))

        accounted = avail + res + transit + deliv + disp
        non_negative = min(avail, res, transit, deliv, disp, total) >= 0
        hub_ok = non_negative and (accounted == total)

        per_hub.append({
            "hub_id": h["hub_id"],
            "name": h["name"],
            "available": avail,
            "reserved": res,
            "in_transit": transit,
            "delivered": deliv,
            "disputed": disp,
            "accounted": accounted,
            "total_received": total,
            "ok": hub_ok,
        })

        totals["total_received"] += total
        totals["available"] += avail
        totals["reserved"] += res
        totals["in_transit"] += transit
        totals["delivered"] += deliv
        totals["disputed"] += disp

    accounted_global = (
        totals["available"]
        + totals["reserved"]
        + totals["in_transit"]
        + totals["delivered"]
        + totals["disputed"]
    )

    assign_reserved_sum = sum(int(a["qty"]) for a in reserved_assigns if a.get("sku") == sku)
    assign_transit_sum = sum(int(a["qty"]) for a in transit_assigns if a.get("sku") == sku)

    conservation_ok = all(h["ok"] for h in per_hub) and (accounted_global == totals["total_received"])
    cross_check_ok = (
        assign_reserved_sum == totals["reserved"]
        and assign_transit_sum == totals["in_transit"]
    )

    return {
        "sku": sku,
        "ok": conservation_ok and cross_check_ok,
        "conservation_ok": conservation_ok,
        "cross_check_ok": cross_check_ok,
        "equation": (
            f"{totals['available']} + {totals['reserved']} + {totals['in_transit']} "
            f"+ {totals['delivered']} + {totals['disputed']} == {totals['total_received']}"
        ),
        "totals": {**totals, "accounted": accounted_global},
        "assignment_cross_check": {
            "reserved_assignments_qty": assign_reserved_sum,
            "hub_reserved_qty": totals["reserved"],
            "in_transit_assignments_qty": assign_transit_sum,
            "hub_in_transit_qty": totals["in_transit"],
        },
        "hubs": per_hub,
    }
