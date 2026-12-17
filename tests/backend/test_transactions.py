"""Tests for WarmGrid atomic DynamoDB transactions, races, leases, reroutes, and custody."""

import pytest

from src.warmgrid.config import (
    STATUS_DELIVERED,
    STATUS_EXPIRED,
    STATUS_IN_TRANSIT,
    STATUS_PARTIAL_DISPUTED,
    STATUS_RECONCILED,
    STATUS_RESERVED,
    ConflictError,
    NotFoundError,
    ValidationError,
)
from src.warmgrid.db import assign_pk, hub_pk, query_audit_events, shelter_pk, sku_sk
from src.warmgrid.invariant import compute_invariant_report
from src.warmgrid.transactions import (
    claim_stock,
    confirm_pickup,
    deliver_assignment,
    expire_lease,
    reconcile_dispute,
    reroute_split,
    simulate_claim_race,
    update_shelter_demand,
)


def test_claim_idempotency_and_invariant(ddb_env):
    table, client = ddb_env["table"], ddb_env["client"]
    scheduled = []

    res1 = claim_stock(
        hub_id="DEPOT-AIIMS",
        shelter_id="SH-AIIMS",
        qty=20,
        volunteer_id="Vol-1",
        idempotency_key="idem-123",
        table=table,
        ddb_client=client,
        schedule_fn=lambda aid, sec, sname: scheduled.append((aid, sec, sname)) or sname,
    )
    assert res1["idempotent_replay"] is False
    assert res1["assignment"]["status"] == STATUS_RESERVED
    assert len(scheduled) == 1

    # Duplicate retry returns exact snapshot without double-decrementing
    res2 = claim_stock(
        hub_id="DEPOT-AIIMS",
        shelter_id="SH-AIIMS",
        qty=20,
        volunteer_id="Vol-1",
        idempotency_key="idem-123",
        table=table,
        ddb_client=client,
    )
    assert res2["idempotent_replay"] is True
    assert res2["assignment"]["assignment_id"] == res1["assignment"]["assignment_id"]

    hub = table.get_item(Key={"PK": hub_pk("DEPOT-AIIMS"), "SK": sku_sk()})["Item"]
    assert hub["available"] == 20
    assert hub["reserved"] == 20

    inv = compute_invariant_report(table=table)
    assert inv["ok"] is True


def test_concurrent_claim_race_exactly_one_wins(ddb_env):
    table, client = ddb_env["table"], ddb_env["client"]
    # DEPOT-AIIMS has 40; claim 20 first so 20 remain, then race two volunteers for the last 20.
    claim_stock("DEPOT-AIIMS", "SH-AIIMS", 20, "Vol-Pre", table=table, ddb_client=client)

    race = simulate_claim_race(
        hub_id="DEPOT-AIIMS",
        shelter_id="SH-OKHLA",
        qty=20,
        volunteer_a="Vol-Alpha",
        volunteer_b="Vol-Beta",
        table=table,
        ddb_client=client,
    )

    assert race["winner"] is not None
    assert race["loser"] is not None
    assert race["loser"]["status_code"] == 409
    assert race["invariant"]["ok"] is True

    hub = table.get_item(Key={"PK": hub_pk("DEPOT-AIIMS"), "SK": sku_sk()})["Item"]
    assert hub["available"] == 0
    assert hub["reserved"] == 40


def test_lease_expiry_releases_unclaimed_stock_and_skips_picked_up(ddb_env):
    table, client = ddb_env["table"], ddb_env["client"]

    claim_a = claim_stock("DEPOT-AIIMS", "SH-AIIMS", 15, "Vol-NoShow", table=table, ddb_client=client)
    aid_a = claim_a["assignment"]["assignment_id"]

    # Force expiry simulates EventBridge firing after 15 min without pickup
    exp_res = expire_lease(aid_a, force=True, table=table, ddb_client=client)
    assert exp_res["expired"] is True
    assert exp_res["assignment"]["status"] == STATUS_EXPIRED

    hub = table.get_item(Key={"PK": hub_pk("DEPOT-AIIMS"), "SK": sku_sk()})["Item"]
    assert hub["available"] == 40
    assert hub["reserved"] == 0
    assert compute_invariant_report(table=table)["ok"] is True

    # Volunteer B claims, picks up on time, then a stale expiry call must be a safe no-op
    claim_b = claim_stock("DEPOT-AIIMS", "SH-AIIMS", 15, "Vol-OnTime", table=table, ddb_client=client)
    aid_b = claim_b["assignment"]["assignment_id"]
    picked = confirm_pickup(aid_b, actor="Vol-OnTime", table=table, ddb_client=client)
    assert picked["status"] == STATUS_IN_TRANSIT

    stale_exp = expire_lease(aid_b, force=True, table=table, ddb_client=client)
    assert stale_exp["expired"] is False
    assert stale_exp["reason"] == f"status_is_{STATUS_IN_TRANSIT}"
    assert compute_invariant_report(table=table)["ok"] is True


def test_mid_route_split_reroute_preserves_in_transit_invariant(ddb_env):
    table, client = ddb_env["table"], ddb_env["client"]

    # Volunteer picks up 35 blankets for SH-NDLS (demand_total = 35)
    asn = claim_stock("DEPOT-KB", "SH-NDLS", 35, "Vol-Route", table=table, ddb_client=client)["assignment"]
    aid = asn["assignment_id"]
    confirm_pickup(aid, actor="Vol-Route", table=table, ddb_client=client)

    # Mid-route: another donor delivers 15 to SH-NDLS -> demand drops from 35 to 20
    updated_sh = update_shelter_demand("SH-NDLS", 20, table=table, ddb_client=client)
    assert updated_sh["demand_unmet"] == -15  # Over-reserved by 15 until rerouted!

    # Reroute 15 blankets mid-route to CRITICAL SH-BAWANA, keep 20 going to SH-NDLS
    split = reroute_split(aid, keep_qty=20, target_shelter_id="SH-BAWANA", table=table, ddb_client=client)
    assert split["parent_assignment"]["qty"] == 20
    assert split["parent_assignment"]["status"] == STATUS_IN_TRANSIT
    assert split["rerouted_assignment"]["qty"] == 15
    assert split["rerouted_assignment"]["shelter_id"] == "SH-BAWANA"

    hub = table.get_item(Key={"PK": hub_pk("DEPOT-KB"), "SK": sku_sk()})["Item"]
    assert hub["in_transit"] == 35
    assert hub["available"] == 45  # Never returned to warehouse!

    sh_ndls = table.get_item(Key={"PK": shelter_pk("SH-NDLS"), "SK": sku_sk()})["Item"]
    sh_bawana = table.get_item(Key={"PK": shelter_pk("SH-BAWANA"), "SK": sku_sk()})["Item"]
    assert sh_ndls["demand_reserved"] == 20
    assert sh_ndls["demand_unmet"] == 0
    assert sh_bawana["demand_reserved"] == 15
    assert sh_bawana["demand_unmet"] == 20
    assert compute_invariant_report(table=table)["ok"] is True


def test_partial_delivery_dispute_and_reconciliation(ddb_env):
    table, client = ddb_env["table"], ddb_env["client"]

    aid = claim_stock("DEPOT-KG", "SH-BAWANA", 30, "Vol-Custody", table=table, ddb_client=client)["assignment"]["assignment_id"]
    confirm_pickup(aid, actor="Vol-Custody", table=table, ddb_client=client)

    # Dispatched 30, shelter signs for 27 -> 3 stay disputed
    partial = deliver_assignment(aid, received_qty=27, actor="Shelter-Lead", table=table, ddb_client=client)
    assert partial["status"] == STATUS_PARTIAL_DISPUTED
    assert partial["delivered_qty"] == 27
    assert partial["disputed_qty"] == 3
    assert compute_invariant_report(table=table)["ok"] is True

    # Reconcile 2 back to hub and 1 confirmed delivered
    r1 = reconcile_dispute(aid, "RETURN_TO_HUB", 2, actor="Coord", table=table, ddb_client=client)
    assert r1["status"] == STATUS_PARTIAL_DISPUTED
    assert r1["disputed_qty"] == 1

    r2 = reconcile_dispute(aid, "CONFIRM_DELIVERED", 1, actor="Coord", table=table, ddb_client=client)
    assert r2["status"] == STATUS_RECONCILED
    assert r2["disputed_qty"] == 0
    assert r2["delivered_qty"] == 28

    hub = table.get_item(Key={"PK": hub_pk("DEPOT-KG"), "SK": sku_sk()})["Item"]
    assert hub["available"] == 32  # 60 - 30 + 2 returned
    assert hub["delivered"] == 28
    assert hub["disputed"] == 0
    assert compute_invariant_report(table=table)["ok"] is True

    events = query_audit_events(limit=10, table=table)
    assert any(e["event_type"] == "DISPUTE_RECONCILED" for e in events)


def test_validation_and_not_found_errors(ddb_env):
    table, client = ddb_env["table"], ddb_env["client"]
    with pytest.raises(ValidationError):
        claim_stock("DEPOT-AIIMS", "SH-AIIMS", 0, "Vol-1", table=table, ddb_client=client)
    with pytest.raises(NotFoundError):
        claim_stock("HUB-NONE", "SH-AIIMS", 5, "Vol-1", table=table, ddb_client=client)
    with pytest.raises(ConflictError):
        claim_stock("DEPOT-AIIMS", "SH-AIIMS", 999, "Vol-1", table=table, ddb_client=client)
