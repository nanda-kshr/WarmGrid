"""NetworkX Min-Cost-Flow allocation solver & Nearest-First benchmark."""

import math
from typing import Any

import networkx as nx

from .config import DISTANCE_COST_PER_KM, URGENCY_PENALTY, URGENCY_TIERS


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in kilometers between two lat/lon coordinates."""
    r = 6371.0
    p1, p2 = math.radians(float(lat1)), math.radians(float(lat2))
    dp = math.radians(float(lat2) - float(lat1))
    dl = math.radians(float(lon2) - float(lon1))
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 2)


def solve_min_cost_flow(hubs: list[dict], shelters: list[dict]) -> list[dict]:
    """Compute urgency-weighted Min-Cost-Flow dispatch plan across hubs and shelters."""
    active_hubs = [h for h in hubs if int(h.get("available", 0)) > 0]
    active_shelters = [s for s in shelters if int(s.get("demand_unmet", 0)) > 0]

    total_demand = sum(int(s["demand_unmet"]) for s in active_shelters)
    total_avail = sum(int(h["available"]) for h in active_hubs)
    if total_demand == 0 or total_avail == 0:
        return []

    g = nx.DiGraph()
    g.add_node("SOURCE", demand=-total_demand)
    g.add_node("SINK", demand=total_demand)
    g.add_node("UNMET")

    g.add_edge("SOURCE", "UNMET", capacity=total_demand, weight=0)

    for h in active_hubs:
        h_node = f"H:{h['hub_id']}"
        avail = int(h["available"])
        g.add_edge("SOURCE", h_node, capacity=avail, weight=0)

    for s in active_shelters:
        s_node = f"S:{s['shelter_id']}"
        unmet = int(s["demand_unmet"])
        penalty = URGENCY_PENALTY.get(s.get("urgency", "MEDIUM"), URGENCY_PENALTY["MEDIUM"])
        g.add_edge("UNMET", s_node, capacity=unmet, weight=penalty)
        g.add_edge(s_node, "SINK", capacity=unmet, weight=0)

        for h in active_hubs:
            h_node = f"H:{h['hub_id']}"
            dist = haversine_km(h["lat"], h["lon"], s["lat"], s["lon"])
            edge_cost = max(1, int(round(dist * DISTANCE_COST_PER_KM)))
            g.add_edge(
                h_node,
                s_node,
                capacity=min(int(h["available"]), unmet),
                weight=edge_cost,
                distance_km=dist,
            )

    flow = nx.min_cost_flow(g)

    plan: list[dict] = []
    shelter_map = {s["shelter_id"]: s for s in active_shelters}
    hub_map = {h["hub_id"]: h for h in active_hubs}

    for h in active_hubs:
        h_node = f"H:{h['hub_id']}"
        for s_node, qty in flow.get(h_node, {}).items():
            if qty > 0 and s_node.startswith("S:"):
                sid = s_node[2:]
                s = shelter_map[sid]
                dist = haversine_km(h["lat"], h["lon"], s["lat"], s["lon"])
                q = int(qty)
                kit_summary = (
                    f"{q} wool 2 kg + {q} tarpaulins"
                    if s.get("exposure") == "Open air"
                    else f"{q} wool 2 kg + {q} ground mats"
                )
                plan.append({
                    "hub_id": h["hub_id"],
                    "hub_name": h["name"],
                    "shelter_id": sid,
                    "shelter_name": s["name"],
                    "urgency": s["urgency"],
                    "qty": q,
                    "kit_summary": kit_summary,
                    "distance_km": dist,
                    "hub_lat": float(hub_map[h["hub_id"]]["lat"]),
                    "hub_lon": float(hub_map[h["hub_id"]]["lon"]),
                    "shelter_lat": float(s["lat"]),
                    "shelter_lon": float(s["lon"]),
                })

    tier_rank = {t: i for i, t in enumerate(URGENCY_TIERS)}
    plan.sort(key=lambda x: (tier_rank.get(x["urgency"], 99), -x["qty"], x["distance_km"]))
    return plan


def solve_nearest_first(hubs: list[dict], shelters: list[dict]) -> list[dict]:
    """Baseline greedy dispatcher: pairs closest hub-shelter edges regardless of urgency."""
    rem_hub = {h["hub_id"]: int(h.get("available", 0)) for h in hubs if int(h.get("available", 0)) > 0}
    rem_shelter = {
        s["shelter_id"]: int(s.get("demand_unmet", 0))
        for s in shelters
        if int(s.get("demand_unmet", 0)) > 0
    }
    hub_map = {h["hub_id"]: h for h in hubs}
    shelter_map = {s["shelter_id"]: s for s in shelters}

    pairs = []
    for hid in rem_hub:
        h = hub_map[hid]
        for sid in rem_shelter:
            s = shelter_map[sid]
            dist = haversine_km(h["lat"], h["lon"], s["lat"], s["lon"])
            pairs.append((dist, hid, sid))
    pairs.sort(key=lambda item: item[0])

    plan: list[dict] = []
    for dist, hid, sid in pairs:
        avail = rem_hub.get(hid, 0)
        need = rem_shelter.get(sid, 0)
        if avail <= 0 or need <= 0:
            continue
        qty = min(avail, need)
        rem_hub[hid] -= qty
        rem_shelter[sid] -= qty
        s = shelter_map[sid]
        h = hub_map[hid]
        plan.append({
            "hub_id": hid,
            "hub_name": h["name"],
            "shelter_id": sid,
            "shelter_name": s["name"],
            "urgency": s["urgency"],
            "qty": qty,
            "distance_km": dist,
        })
    return plan


def evaluate_plan(plan: list[dict], shelters: list[dict]) -> dict[str, Any]:
    """Measure real tier-by-tier fulfillment percentages and average distance."""
    delivered_by_shelter: dict[str, int] = {}
    total_dist_weighted = 0.0
    total_dispatched = 0

    for step in plan:
        sid = step["shelter_id"]
        qty = int(step["qty"])
        delivered_by_shelter[sid] = delivered_by_shelter.get(sid, 0) + qty
        total_dist_weighted += float(step["distance_km"]) * qty
        total_dispatched += qty

    by_tier = {t: {"demand": 0, "fulfilled": 0} for t in URGENCY_TIERS}
    for s in shelters:
        tier = s.get("urgency", "MEDIUM")
        unmet = max(0, int(s.get("demand_unmet", 0)))
        if tier not in by_tier:
            by_tier[tier] = {"demand": 0, "fulfilled": 0}
        by_tier[tier]["demand"] += unmet
        by_tier[tier]["fulfilled"] += min(unmet, delivered_by_shelter.get(s["shelter_id"], 0))

    total_demand = sum(v["demand"] for v in by_tier.values())
    total_fulfilled = sum(v["fulfilled"] for v in by_tier.values())

    def pct(num: int, den: int) -> float:
        return round((num / den) * 100.0, 1) if den > 0 else 100.0

    return {
        "total_demand": total_demand,
        "total_fulfilled": total_fulfilled,
        "total_fulfillment_pct": pct(total_fulfilled, total_demand),
        "critical_demand": by_tier["CRITICAL"]["demand"],
        "critical_fulfilled": by_tier["CRITICAL"]["fulfilled"],
        "critical_fulfillment_pct": pct(by_tier["CRITICAL"]["fulfilled"], by_tier["CRITICAL"]["demand"]),
        "high_demand": by_tier["HIGH"]["demand"],
        "high_fulfilled": by_tier["HIGH"]["fulfilled"],
        "high_fulfillment_pct": pct(by_tier["HIGH"]["fulfilled"], by_tier["HIGH"]["demand"]),
        "medium_demand": by_tier["MEDIUM"]["demand"],
        "medium_fulfilled": by_tier["MEDIUM"]["fulfilled"],
        "medium_fulfillment_pct": pct(by_tier["MEDIUM"]["fulfilled"], by_tier["MEDIUM"]["demand"]),
        "avg_distance_km": round(total_dist_weighted / total_dispatched, 2) if total_dispatched > 0 else 0.0,
    }


def run_benchmark(hubs: list[dict], shelters: list[dict]) -> dict:
    """Compare Nearest-First vs WarmGrid Min-Cost Flow on the live graph."""
    mcf_plan = solve_min_cost_flow(hubs, shelters)
    nf_plan = solve_nearest_first(hubs, shelters)

    mcf_metrics = evaluate_plan(mcf_plan, shelters)
    nf_metrics = evaluate_plan(nf_plan, shelters)

    return {
        "dataset_note": "Simulated Delhi shelter demand on real DUSIB coordinates",
        "warmgrid_mcf": {
            "algorithm": "NetworkX Min-Cost Flow (Urgency-Tiered)",
            "metrics": mcf_metrics,
            "allocations": mcf_plan,
        },
        "nearest_first": {
            "algorithm": "Greedy Nearest-First Baseline",
            "metrics": nf_metrics,
            "allocations": nf_plan,
        },
        "critical_gain_pct_points": round(
            mcf_metrics["critical_fulfillment_pct"] - nf_metrics["critical_fulfillment_pct"], 1
        ),
    }


def suggest_reroute(assignment: dict, shelters: list[dict]) -> dict | None:
    """Suggest an optimal mid-route split target when current shelter has excess reserved stock."""
    cur_sid = assignment["shelter_id"]
    cur_shelter = next((s for s in shelters if s["shelter_id"] == cur_sid), None)
    if not cur_shelter:
        return None

    unmet = int(cur_shelter.get("demand_unmet", 0))
    if unmet >= 0:
        return None

    excess = min(int(assignment["qty"]), abs(unmet))
    keep_qty = int(assignment["qty"]) - excess

    tier_rank = {t: i for i, t in enumerate(URGENCY_TIERS)}
    candidates = [
        s for s in shelters
        if s["shelter_id"] != cur_sid and int(s.get("demand_unmet", 0)) >= excess
    ]
    if not candidates:
        candidates = [
            s for s in shelters
            if s["shelter_id"] != cur_sid and int(s.get("demand_unmet", 0)) > 0
        ]
    if not candidates:
        return None

    candidates.sort(
        key=lambda s: (
            tier_rank.get(s.get("urgency", "MEDIUM"), 99),
            haversine_km(cur_shelter["lat"], cur_shelter["lon"], s["lat"], s["lon"]),
        )
    )
    target = candidates[0]
    reroute_qty = min(excess, int(target["demand_unmet"]))
    return {
        "assignment_id": assignment["assignment_id"],
        "from_shelter_id": cur_sid,
        "to_shelter_id": target["shelter_id"],
        "to_shelter_name": target["name"],
        "to_shelter_urgency": target["urgency"],
        "keep_qty": int(assignment["qty"]) - reroute_qty,
        "reroute_qty": reroute_qty,
    }


def score_shelters(hubs: list[dict], shelters: list[dict]) -> list[dict]:
    """Compute transparent priority scores & 'Why' explanations for Coordinator Console."""
    urgency_pts_map = {"CRITICAL": 45, "HIGH": 28, "MEDIUM": 12}
    scored = []
    for s in shelters:
        total = max(1, int(s.get("demand_total", 1)))
        unmet = max(0, int(s.get("demand_unmet", 0)))
        unmet_ratio = min(1.0, unmet / total)

        urgency_pts = urgency_pts_map.get(s.get("urgency", "MEDIUM"), 12)
        unmet_pts = round(unmet_ratio * 25)
        wait_mins = int(s.get("last_confirmed_minutes_ago", 15))
        wait_pts = min(15, round(wait_mins / 5))
        cold_pts = 15 if s.get("cold_exposure") else 0
        zone_factor = float(s.get("zone_factor", 1.0))
        cooldown_hours = int(s.get("cooldown_hours", 0))
        raw_score = urgency_pts + unmet_pts + wait_pts + cold_pts
        total_score = min(100, max(5, round(raw_score * zone_factor)))

        # Find nearest hub & nearest alternative
        hub_dists = sorted(
            [
                {
                    "hub_id": h["hub_id"],
                    "hub_name": h["name"],
                    "available": int(h.get("available", 0)),
                    "distance_km": haversine_km(h["lat"], h["lon"], s["lat"], s["lon"]),
                }
                for h in hubs
            ],
            key=lambda x: x["distance_km"],
        )

        scored.append({
            **s,
            "priority_score": total_score,
            "is_stale": wait_mins >= 45,
            "cooldown_hours": cooldown_hours,
            "zone_factor": zone_factor,
            "under_service_weight": round(unmet_ratio * zone_factor, 2),
            "score_breakdown": {
                "urgency_points": urgency_pts,
                "unmet_share_points": unmet_pts,
                "wait_time_points": wait_pts,
                "cold_exposure_points": cold_pts,
            },
            "nearest_hubs": hub_dists,
        })

    scored.sort(key=lambda item: (-item["priority_score"], -int(item.get("demand_unmet", 0))))
    return scored


def build_warmth_kit(target_warmth: int, min_temp_c: float, exposure: str) -> dict:
    """Compare naive thin charity blankets vs engineered thermal kit for tonight's weather."""
    qty = max(1, int(target_warmth))
    # Naive order: charity blanket (<1 kg) gives only 0.4 warmth units each
    naive_units = round(qty * 0.4, 1)
    blocked = float(min_temp_c) < 8.0 or exposure == "Open air"

    wool_count = max(1, round(qty * 0.5))
    secondary_name = "tarpaulins" if exposure == "Open air" else "ground mats"
    secondary_count = wool_count
    # 1 wool 2 kg (1.5) + 1 mat/tarp (0.5) = 2.0 warmth units per pair
    rebuilt_units = round(wool_count * 1.5 + secondary_count * 0.5, 1)

    return {
        "required_warmth": qty,
        "min_temp_c": float(min_temp_c),
        "exposure": exposure,
        "thin_blanket_blocked": blocked,
        "warning": (
            f"Thin blankets alone blocked below 8 °C (tonight: {min_temp_c} °C, {exposure})."
            if blocked
            else "Standard thermal bundle permitted above 8 °C."
        ),
        "ordered_naive": {
            "label": f"{qty} × charity blanket (<1 kg)",
            "warmth_units": naive_units,
        },
        "rebuilt_kit": {
            "label": f"{wool_count} × wool 2 kg + {secondary_count} × {secondary_name}",
            "wool_qty": wool_count,
            "secondary_qty": secondary_count,
            "secondary_name": secondary_name,
            "warmth_units": rebuilt_units,
        },
    }
