"""HTTP API v2 Lambda router for WarmGrid."""

import json
from typing import Any

from aws_lambda_powertools import Logger

from src.warmgrid.config import DEFAULT_SKU, ValidationError, WarmGridError
from src.warmgrid.db import get_table, query_audit_events, query_gsi1
from src.warmgrid.invariant import compute_invariant_report
from src.warmgrid.seed_data import seed_database
from src.warmgrid.solver import run_benchmark, solve_min_cost_flow, suggest_reroute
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

logger = Logger()

CORS_HEADERS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type,X-Idempotency-Key",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
}


def _response(status_code: int, body: Any) -> dict:
    return {
        "statusCode": status_code,
        "headers": CORS_HEADERS,
        "body": json.dumps(body, default=str),
    }


def _parse_body(event: dict) -> dict:
    raw = event.get("body")
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
        if not isinstance(parsed, dict):
            raise ValidationError("Request body must be a JSON object")
        return parsed
    except json.JSONDecodeError as exc:
        raise ValidationError("Invalid JSON body") from exc


def _get_header(event: dict, name: str) -> str | None:
    headers = event.get("headers") or {}
    lower = name.lower()
    for k, v in headers.items():
        if k.lower() == lower:
            return v
    return None


def _get_all_assignments(table=None) -> list[dict]:
    statuses = ("RESERVED", "IN_TRANSIT", "REROUTED", "EXPIRED", "DELIVERED", "PARTIAL_DISPUTED", "RECONCILED")
    items: list[dict] = []
    for st in statuses:
        items.extend(query_gsi1(f"STATUS#{st}", table=table))
    items.sort(key=lambda a: a.get("created_at", ""), reverse=True)
    return items


def _build_state_payload(table=None) -> dict:
    hubs = query_gsi1("ENTITY#HUB", table=table)
    shelters = query_gsi1("ENTITY#SHELTER", table=table)
    assignments = _get_all_assignments(table=table)
    audit = query_audit_events(limit=40, table=table)
    invariant = compute_invariant_report(table=table)

    # Identify any in-transit assignments whose shelter became over-reserved mid-route
    reroute_suggestions = []
    for asn in assignments:
        if asn.get("status") == "IN_TRANSIT":
            sug = suggest_reroute(asn, shelters)
            if sug:
                reroute_suggestions.append(sug)

    return {
        "simulated_data_notice": "All live inventory, demand, and volunteer telemetry are simulated on Delhi shelter locations.",
        "hubs": hubs,
        "shelters": shelters,
        "assignments": assignments,
        "reroute_suggestions": reroute_suggestions,
        "invariant": invariant,
        "audit": audit,
    }


@logger.inject_lambda_context(log_event=False)
def lambda_handler(event, context):
    route_key = event.get("routeKey")
    if not route_key:
        method = (event.get("requestContext") or {}).get("http", {}).get("method", "GET")
        path = event.get("rawPath", "/")
        route_key = f"{method} {path}"

    if route_key.startswith("OPTIONS "):
        return _response(200, {"ok": True})

    path_params = event.get("pathParameters") or {}
    table = get_table()

    try:
        if route_key == "GET /health":
            return _response(200, {"status": "ok", "service": "warmgrid"})

        if route_key == "GET /state":
            # Auto-seed once on fresh empty table so first load works immediately
            if not query_gsi1("ENTITY#HUB", table=table):
                seed_database(table=table, reset=False)
            return _response(200, _build_state_payload(table=table))

        if route_key == "POST /seed":
            body = _parse_body(event)
            res = seed_database(table=table, reset=bool(body.get("reset", True)))
            return _response(200, {**res, "state": _build_state_payload(table=table)})

        if route_key == "POST /claims":
            body = _parse_body(event)
            idem = _get_header(event, "x-idempotency-key") or body.get("idempotency_key")
            res = claim_stock(
                hub_id=body.get("hub_id", ""),
                shelter_id=body.get("shelter_id", ""),
                qty=body.get("qty"),
                volunteer_id=body.get("volunteer_id", ""),
                idempotency_key=idem,
                sku=body.get("sku", DEFAULT_SKU),
                lease_seconds=body.get("lease_seconds"),
                table=table,
            )
            status = 200 if res.get("idempotent_replay") else 201
            return _response(status, {**res, "invariant": compute_invariant_report(table=table)})

        if route_key == "POST /claims/race":
            body = _parse_body(event)
            res = simulate_claim_race(
                hub_id=body.get("hub_id", "HUB-SOUTH"),
                shelter_id=body.get("shelter_id", "SH-OKHLA"),
                qty=int(body.get("qty", 20)),
                volunteer_a=body.get("volunteer_a", "Volunteer-Alpha"),
                volunteer_b=body.get("volunteer_b", "Volunteer-Beta"),
                lease_seconds=body.get("lease_seconds"),
                table=table,
            )
            return _response(200, res)

        if route_key == "POST /assignments/{id}/pickup":
            aid = path_params.get("id", "")
            body = _parse_body(event)
            asn = confirm_pickup(aid, actor=body.get("actor", "volunteer"), table=table)
            return _response(200, {"assignment": asn, "invariant": compute_invariant_report(table=table)})

        if route_key == "POST /assignments/{id}/expire":
            aid = path_params.get("id", "")
            body = _parse_body(event)
            res = expire_lease(
                aid,
                actor=body.get("actor", "coordinator-demo-timeout"),
                force=bool(body.get("force", True)),
                table=table,
            )
            return _response(200, {**res, "invariant": compute_invariant_report(table=table)})

        if route_key == "POST /assignments/{id}/reroute":
            aid = path_params.get("id", "")
            body = _parse_body(event)
            res = reroute_split(
                assignment_id=aid,
                keep_qty=body.get("keep_qty"),
                target_shelter_id=body.get("target_shelter_id", ""),
                actor=body.get("actor", "coordinator"),
                table=table,
            )
            return _response(200, {**res, "invariant": compute_invariant_report(table=table)})

        if route_key == "POST /assignments/{id}/deliver":
            aid = path_params.get("id", "")
            body = _parse_body(event)
            asn = deliver_assignment(
                assignment_id=aid,
                received_qty=body.get("received_qty"),
                actor=body.get("actor", "shelter-lead"),
                table=table,
            )
            return _response(200, {"assignment": asn, "invariant": compute_invariant_report(table=table)})

        if route_key == "POST /assignments/{id}/reconcile":
            aid = path_params.get("id", "")
            body = _parse_body(event)
            asn = reconcile_dispute(
                assignment_id=aid,
                resolution=body.get("resolution", ""),
                recovered_qty=body.get("recovered_qty"),
                actor=body.get("actor", "coordinator"),
                table=table,
            )
            return _response(200, {"assignment": asn, "invariant": compute_invariant_report(table=table)})

        if route_key == "POST /shelters/{id}/demand":
            sid = path_params.get("id", "")
            body = _parse_body(event)
            sh = update_shelter_demand(
                shelter_id=sid,
                new_demand_total=body.get("new_demand_total"),
                actor=body.get("actor", "coordinator"),
                table=table,
            )
            shelters = query_gsi1("ENTITY#SHELTER", table=table)
            in_transit = query_gsi1("STATUS#IN_TRANSIT", table=table)
            suggestions = [s for s in (suggest_reroute(a, shelters) for a in in_transit) if s]
            return _response(200, {"shelter": sh, "reroute_suggestions": suggestions})

        if route_key == "GET /optimize":
            hubs = query_gsi1("ENTITY#HUB", table=table)
            shelters = query_gsi1("ENTITY#SHELTER", table=table)
            return _response(200, {"allocations": solve_min_cost_flow(hubs, shelters)})

        if route_key == "GET /benchmark":
            hubs = query_gsi1("ENTITY#HUB", table=table)
            shelters = query_gsi1("ENTITY#SHELTER", table=table)
            return _response(200, run_benchmark(hubs, shelters))

        if route_key == "GET /audit":
            return _response(200, {"events": query_audit_events(limit=60, table=table)})

        return _response(404, {"error": f"Route not found: {route_key}"})

    except WarmGridError as exc:
        logger.warning(
            "Domain error",
            extra={"route": route_key, "error_code": exc.error_code, "error_message": exc.message},
        )
        return _response(exc.status_code, {"error": exc.message, "code": exc.error_code, "details": exc.details})
    except Exception as exc:  # pragma: no cover - defensive fallback
        logger.exception("Unhandled error", extra={"route": route_key})
        return _response(500, {"error": "Internal server error", "details": str(exc)})
