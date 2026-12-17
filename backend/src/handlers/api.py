"""HTTP API v2 Lambda router for WarmGrid."""

import json
from typing import Any

from aws_lambda_powertools import Logger

from src.warmgrid.config import DEFAULT_SKU, ValidationError, WarmGridError
from src.warmgrid.db import from_ddb, get_table, query_audit_events, query_gsi1
from src.warmgrid.field_triage import parse_field_note
from src.warmgrid.invariant import compute_invariant_report
from src.warmgrid.ml_forecaster import forecast_all_sites, forecast_site_surge
from src.warmgrid.seed_data import SEED_VOLUNTEERS, SEED_WEATHER, seed_database
from src.warmgrid.solver import build_warmth_kit, run_benchmark, score_shelters, solve_min_cost_flow, suggest_reroute
from src.warmgrid.transactions import (
    acknowledge_reroute,
    claim_stock,
    confirm_pickup,
    deliver_assignment,
    expire_lease,
    override_allocation,
    reconcile_dispute,
    reroute_split,
    save_approved_plan,
    simulate_claim_race,
    simulate_weather_trigger,
    update_shelter_demand,
    verify_delivery,
)
from src.warmgrid.weather import sync_live_weather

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
    raw_shelters = query_gsi1("ENTITY#SHELTER", table=table)
    shelters = score_shelters(hubs, raw_shelters)
    open_pickups = query_gsi1("ENTITY#OPEN_PICKUP", table=table)
    assignments = _get_all_assignments(table=table)
    audit = query_audit_events(limit=60, table=table)
    invariant = compute_invariant_report(table=table)

    reroute_suggestions = []
    for asn in assignments:
        if asn.get("status") == "IN_TRANSIT":
            sug = suggest_reroute(asn, shelters)
            if sug:
                reroute_suggestions.append(sug)

    weather_item = table.get_item(Key={"PK": "WEATHER#CURRENT", "SK": "STATE"}).get("Item") if table else None
    weather = from_ddb(weather_item) if weather_item else SEED_WEATHER
    ml_bundle = forecast_all_sites(shelters, weather)
    forecast_by_sid = {f["shelter_id"]: f for f in ml_bundle["forecasts"]}
    enriched_shelters = [{**s, "ml_forecast": forecast_by_sid.get(s["shelter_id"])} for s in shelters]

    return {
        "simulated_data_notice": "Shelter metadata: DUSIB (real, snapshot 16 Dec) · Demand, volunteers, stock: simulated",
        "weather": weather,
        "ml_model": ml_bundle["model"],
        "hubs": hubs,
        "shelters": enriched_shelters,
        "open_pickups": open_pickups,
        "volunteers": SEED_VOLUNTEERS,
        "assignments": assignments,
        "reroute_suggestions": reroute_suggestions,
        "invariant": invariant,
        "audit": audit,
    }


def _run_ops_scenario(name: str, table) -> dict:
    """Execute one-click deterministic proof scenarios on the Ops panel."""
    if name == "noshow":
        reserved = query_gsi1("STATUS#RESERVED", table=table)
        if reserved:
            target = reserved[0]
            aid = target["assignment_id"]
        else:
            hubs = [h for h in query_gsi1("ENTITY#HUB", table=table) if int(h.get("available", 0)) >= 15]
            if not hubs:
                seed_database(table=table, reset=True)
                hubs = query_gsi1("ENTITY#HUB", table=table)
            hub = hubs[0]
            claimed = claim_stock(hub["hub_id"], "SH-OKHLA", 15, "Kabir", table=table)
            aid = claimed["assignment"]["assignment_id"]
        exp = expire_lease(aid, actor="EventBridge-Scheduler-Sim", force=True, table=table)
        return {"scenario": "noshow", "expired": exp, "invariant": compute_invariant_report(table=table)}

    if name == "demand-change":
        hubs = [h for h in query_gsi1("ENTITY#HUB", table=table) if int(h.get("available", 0)) >= 30]
        if not hubs:
            seed_database(table=table, reset=True)
        claimed = claim_stock("DEPOT-KB", "SH-SARAI", 30, "Meera", table=table)
        aid = claimed["assignment"]["assignment_id"]
        confirm_pickup(aid, actor="Meera", table=table)
        update_shelter_demand("SH-SARAI", 10, actor="Site-Sarai", table=table)
        shelters = query_gsi1("ENTITY#SHELTER", table=table)
        in_transit = query_gsi1("STATUS#IN_TRANSIT", table=table)
        suggestions = [s for s in (suggest_reroute(a, shelters) for a in in_transit) if s]
        return {
            "scenario": "demand-change",
            "assignment_id": aid,
            "reroute_suggestions": suggestions,
            "invariant": compute_invariant_report(table=table),
        }

    if name == "partial-delivery":
        hubs = [h for h in query_gsi1("ENTITY#HUB", table=table) if int(h.get("available", 0)) >= 30]
        if not hubs:
            seed_database(table=table, reset=True)
        claimed = claim_stock("DEPOT-KG", "SH-BAWANA", 30, "Aarav", table=table)
        aid = claimed["assignment"]["assignment_id"]
        confirm_pickup(aid, actor="Aarav", table=table)
        delivered = deliver_assignment(aid, received_qty=27, actor="Site-Bawana", table=table)
        return {
            "scenario": "partial-delivery",
            "assignment": delivered,
            "invariant": compute_invariant_report(table=table),
        }

    if name == "rain-trigger":
        weather = simulate_weather_trigger("HEAVY_RAIN", actor="ProofLab-Weather", table=table)
        return {
            "scenario": "rain-trigger",
            "weather": weather,
            "invariant": compute_invariant_report(table=table),
        }

    raise ValidationError(f"Unknown ops scenario: {name}")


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
            if not query_gsi1("ENTITY#HUB", table=table):
                seed_database(table=table, reset=False)
                sync_live_weather(table=table)
            return _response(200, _build_state_payload(table=table))

        if route_key == "POST /seed":
            body = _parse_body(event)
            res = seed_database(table=table, reset=bool(body.get("reset", True)))
            sync_live_weather(table=table)
            return _response(200, {**res, "state": _build_state_payload(table=table)})

        if route_key in ("POST /claims", "POST /assignments/claim"):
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
                pickup_id=body.get("pickup_id"),
                table=table,
            )
            status = 200 if res.get("idempotent_replay") else 201
            return _response(status, {**res, "invariant": compute_invariant_report(table=table)})

        if route_key == "POST /claims/race":
            body = _parse_body(event)
            res = simulate_claim_race(
                hub_id=body.get("hub_id", "DEPOT-AIIMS"),
                shelter_id=body.get("shelter_id", "SH-OKHLA"),
                qty=int(body.get("qty", 25)),
                volunteer_a=body.get("volunteer_a", "Meera"),
                volunteer_b=body.get("volunteer_b", "Aarav"),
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
                actor=body.get("actor", "EventBridge-Scheduler-Sim"),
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

        if route_key == "POST /assignments/{id}/acknowledge":
            aid = path_params.get("id", "")
            body = _parse_body(event)
            asn = acknowledge_reroute(aid, actor=body.get("actor", "volunteer"), table=table)
            return _response(200, {"assignment": asn})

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

        if route_key == "POST /assignments/{id}/verify":
            aid = path_params.get("id", "")
            body = _parse_body(event)
            asn = verify_delivery(
                assignment_id=aid,
                code=body.get("code", ""),
                received_qty=body.get("received_qty"),
                actor=body.get("actor", "shelter-manager"),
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
                urgency=body.get("urgency"),
                cold_exposure=body.get("cold_exposure"),
                table=table,
            )
            shelters = query_gsi1("ENTITY#SHELTER", table=table)
            in_transit = query_gsi1("STATUS#IN_TRANSIT", table=table)
            suggestions = [s for s in (suggest_reroute(a, shelters) for a in in_transit) if s]
            return _response(200, {"shelter": sh, "reroute_suggestions": suggestions})

        if route_key == "POST /demands":
            body = _parse_body(event)
            sh = update_shelter_demand(
                shelter_id=body.get("shelter_id", ""),
                new_demand_total=body.get("new_demand_total"),
                actor=body.get("actor", "shelter-manager"),
                urgency=body.get("urgency"),
                cold_exposure=body.get("cold_exposure"),
                table=table,
            )
            return _response(200, {"shelter": sh})

        if route_key in ("GET /optimize", "POST /allocate"):
            hubs = query_gsi1("ENTITY#HUB", table=table)
            shelters = query_gsi1("ENTITY#SHELTER", table=table)
            return _response(200, {"allocations": solve_min_cost_flow(hubs, shelters)})

        if route_key == "POST /allocate/approve":
            body = _parse_body(event)
            allocs = body.get("allocations")
            if not isinstance(allocs, list) or not allocs:
                hubs = query_gsi1("ENTITY#HUB", table=table)
                shelters = query_gsi1("ENTITY#SHELTER", table=table)
                allocs = solve_min_cost_flow(hubs, shelters)
            pickups = save_approved_plan(allocs, actor=body.get("actor", "coordinator"), table=table)
            return _response(201, {"pickups_created": len(pickups), "open_pickups": pickups})

        if route_key == "POST /override":
            body = _parse_body(event)
            res = override_allocation(
                hub_id=body.get("hub_id", ""),
                shelter_id=body.get("shelter_id", ""),
                qty=body.get("qty"),
                reason=body.get("reason", ""),
                volunteer_id=body.get("volunteer_id", "Aarav"),
                actor=body.get("actor", "coordinator"),
                table=table,
            )
            return _response(201, {**res, "invariant": compute_invariant_report(table=table)})

        if route_key == "POST /ops/scenario/{name}":
            scenario_name = path_params.get("name", "")
            return _response(200, _run_ops_scenario(scenario_name, table=table))

        if route_key == "POST /weather/simulate":
            body = _parse_body(event)
            weather = simulate_weather_trigger(
                trigger=body.get("trigger", ""),
                actor=body.get("actor", "Coordinator-Weather"),
                table=table,
            )
            return _response(200, {"weather": weather, "state": _build_state_payload(table=table)})

        if route_key == "POST /weather/live":
            weather = sync_live_weather(table=table)
            return _response(200, {"weather": weather, "state": _build_state_payload(table=table)})

        if route_key == "GET /ml/forecast":
            shelters = query_gsi1("ENTITY#SHELTER", table=table)
            weather_item = table.get_item(Key={"PK": "WEATHER#CURRENT", "SK": "STATE"}).get("Item")
            weather = from_ddb(weather_item) if weather_item else SEED_WEATHER
            return _response(200, forecast_all_sites(shelters, weather))

        if route_key == "POST /triage/parse":
            body = _parse_body(event)
            shelters = query_gsi1("ENTITY#SHELTER", table=table)
            proposal = parse_field_note(body.get("message", ""), shelters)
            return _response(200, proposal)

        if route_key == "POST /kits/build":
            body = _parse_body(event)
            kit = build_warmth_kit(
                target_warmth=int(body.get("target_warmth", 40)),
                min_temp_c=float(body.get("min_temp_c", 6.4)),
                exposure=body.get("exposure", "Open air"),
            )
            return _response(200, kit)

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
