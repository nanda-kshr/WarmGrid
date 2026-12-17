"""Tests for WarmGrid NetworkX Min-Cost-Flow solver and Nearest-First benchmark."""

from src.warmgrid.db import query_gsi1
from src.warmgrid.solver import run_benchmark, solve_min_cost_flow, solve_nearest_first, suggest_reroute


def test_min_cost_flow_beats_nearest_first_on_critical_shelters(ddb_env):
    table = ddb_env["table"]
    hubs = query_gsi1("ENTITY#HUB", table=table)
    shelters = query_gsi1("ENTITY#SHELTER", table=table)

    bench = run_benchmark(hubs, shelters)
    mcf = bench["warmgrid_mcf"]["metrics"]
    nf = bench["nearest_first"]["metrics"]

    # Real measured numbers on the Delhi seed dataset:
    # Critical shelters (Bawana 35, Okhla 30, Narela 25 = 90) must be 100% served by Min-Cost Flow,
    # whereas Nearest-First starves outer critical shelters by dumping stock into nearby MEDIUM shelters.
    assert mcf["critical_fulfillment_pct"] == 100.0
    assert nf["critical_fulfillment_pct"] < mcf["critical_fulfillment_pct"]
    assert bench["critical_gain_pct_points"] > 0
    assert mcf["total_fulfilled"] == 180


def test_solver_handles_empty_supply_or_demand():
    assert solve_min_cost_flow([], []) == []
    assert solve_nearest_first([], []) == []

    hubs = [{"hub_id": "H1", "name": "H", "lat": 28.6, "lon": 77.2, "available": 0}]
    shelters = [{"shelter_id": "S1", "name": "S", "lat": 28.7, "lon": 77.1, "urgency": "CRITICAL", "demand_unmet": 20}]
    assert solve_min_cost_flow(hubs, shelters) == []


def test_suggest_reroute_picks_highest_urgency_unmet_shelter():
    shelters = [
        {"shelter_id": "SH-A", "name": "A", "lat": 28.64, "lon": 77.22, "urgency": "MEDIUM", "demand_unmet": -30},
        {"shelter_id": "SH-M", "name": "Med", "lat": 28.65, "lon": 77.23, "urgency": "MEDIUM", "demand_unmet": 40},
        {"shelter_id": "SH-C", "name": "Crit", "lat": 28.80, "lon": 77.05, "urgency": "CRITICAL", "demand_unmet": 35},
    ]
    asn = {"assignment_id": "ASN-1", "shelter_id": "SH-A", "qty": 50}
    sug = suggest_reroute(asn, shelters)
    assert sug is not None
    assert sug["to_shelter_id"] == "SH-C"
    assert sug["keep_qty"] == 20
    assert sug["reroute_qty"] == 30
