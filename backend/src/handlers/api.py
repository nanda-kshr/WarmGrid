import json
import os
import re
from datetime import datetime, timezone
from typing import Any

from src import service
from src.domain.auth import public_user_dict, verify_jwt
from src.domain.state_machine import InvalidTransitionError

try:
    import boto3
except ImportError:
    boto3 = None


COORD_ROLES = {"COORDINATOR", "SENIOR"}


def _response(status_code: int, body: Any) -> dict[str, Any]:
    return {
        "statusCode": status_code,
        "headers": {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
        },
        "body": json.dumps(body, default=str),
    }


def _parse_body(event: dict[str, Any]) -> dict[str, Any]:
    raw = event.get("body")
    if not raw:
        return {}
    if isinstance(raw, dict):
        return raw
    if event.get("isBase64Encoded"):
        import base64

        raw = base64.b64decode(raw).decode("utf-8")
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError as exc:
        raise ValueError("Invalid JSON body") from exc


def _header(event: dict[str, Any], name: str) -> str | None:
    headers = event.get("headers") or {}
    lower = name.lower()
    for k, v in headers.items():
        if k.lower() == lower:
            return v
    return None


def _client_ip(event: dict[str, Any]) -> str:
    return (
        event.get("requestContext", {}).get("http", {}).get("sourceIp")
        or _header(event, "x-forwarded-for")
        or "local"
    )


def _extract_auth_user(event: dict[str, Any]) -> dict[str, Any] | None:
    auth_header = _header(event, "authorization") or ""
    if not auth_header.lower().startswith("bearer "):
        return None
    token = auth_header[7:].strip()
    return verify_jwt(token)


def _is_public_route(method: str, path: str, qs: dict[str, Any]) -> bool:
    if method == "GET" and path in ("/", "/health"):
        return True
    if method == "POST" and path in ("/auth/login", "/reports", "/photos/presign"):
        return True
    if method == "GET" and (
        re.fullmatch(r"/track/[^/]+", path) or re.fullmatch(r"/reports/track/[^/]+", path)
    ):
        return True
    if method == "GET" and path == "/dashboard" and qs.get("public") in ("1", "true"):
        return True
    return False


def _sanitize_case_for_volunteer(case_item: dict[str, Any]) -> dict[str, Any]:
    out = dict(case_item)
    if out.get("status") == "OFFERED":
        out["phone"] = None
    return out


def route_request(event: dict[str, Any]) -> dict[str, Any]:
    method = (
        event.get("requestContext", {}).get("http", {}).get("method")
        or event.get("httpMethod")
        or "GET"
    ).upper()
    path = (event.get("rawPath") or event.get("path") or "/").rstrip("/") or "/"
    qs = event.get("queryStringParameters") or {}

    if method == "OPTIONS":
        return _response(204, {})

    try:
        # Public routes
        if method == "GET" and path in ("/", "/health"):
            table_name = os.environ.get("TABLE_NAME", "")
            table_status = "local-json"
            if table_name and boto3 is not None and not os.environ.get("LOCAL_STORE_PATH"):
                ddb = boto3.client("dynamodb")
                desc = ddb.describe_table(TableName=table_name)
                table_status = desc["Table"]["TableStatus"]
            return _response(
                200,
                {
                    "ok": True,
                    "service": "winterrescue-api",
                    "table": table_name or "local",
                    "tableStatus": table_status,
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                },
            )

        body = _parse_body(event) if method in ("POST", "PUT", "PATCH") else {}

        if method == "POST" and path == "/auth/login":
            try:
                res = service.login_user(
                    email=str(body.get("email", "")),
                    password=str(body.get("password", "")),
                    client_ip=_client_ip(event),
                )
                return _response(200, res)
            except PermissionError as exc:
                return _response(429, {"error": str(exc)})
            except ValueError as exc:
                return _response(401, {"error": str(exc)})

        if method == "POST" and path == "/photos/presign":
            return _response(
                200,
                service.create_presigned_upload(
                    body.get("filename", "photo.jpg"),
                    body.get("contentType", "image/jpeg"),
                ),
            )

        if method == "POST" and path == "/reports":
            idem = _header(event, "idempotency-key") or _header(event, "x-idempotency-key")
            res = service.create_report(body, idempotency_key=idem)
            return _response(200 if res["idempotentReplay"] else 201, res)

        if m := re.fullmatch(r"/(?:reports/)?track/([^/]+)", path):
            if method == "GET":
                item = service.track_by_code(m.group(1))
                return _response(200, {"item": item}) if item else _response(404, {"error": "Tracking code not found"})

        if method == "GET" and path == "/dashboard" and qs.get("public") in ("1", "true"):
            return _response(200, service.get_dashboard(public_mode=True))

        # Everything below requires a valid JWT Bearer token
        user = _extract_auth_user(event)
        if not user:
            return _response(401, {"error": "Authentication required"})

        role = str(user.get("role", "")).upper()
        actor = str(user.get("email") or user.get("sub") or "authenticated")
        token_vol_id = user.get("volunteerId")
        token_shelter_id = user.get("shelterId")

        if method == "GET" and path == "/auth/me":
            return _response(200, {"user": public_user_dict(user)})

        # Volunteers endpoints
        if method == "GET" and path == "/volunteers":
            vols = service.list_volunteers()
            if role in COORD_ROLES:
                return _response(200, {"volunteers": vols})
            if role == "VOLUNTEER":
                return _response(200, {"volunteers": [v for v in vols if v["id"] == token_vol_id]})
            return _response(403, {"error": "Forbidden"})

        if m := re.fullmatch(r"/volunteers/([^/]+)", path):
            if method == "GET":
                target_id = m.group(1)
                if role == "VOLUNTEER" and target_id != token_vol_id:
                    return _response(403, {"error": "Forbidden: cannot access another volunteer"})
                if role not in COORD_ROLES and role != "VOLUNTEER":
                    return _response(403, {"error": "Forbidden"})
                vols = [v for v in service.list_volunteers() if v["id"] == target_id]
                return _response(200, {"volunteer": vols[0]}) if vols else _response(404, {"error": "Volunteer not found"})

        if m := re.fullmatch(r"/volunteers/([^/]+)/action", path):
            if method == "POST":
                target_id = m.group(1)
                if role == "VOLUNTEER":
                    if target_id != token_vol_id:
                        return _response(403, {"error": "Forbidden: cannot act for another volunteer"})
                    effective_vol_id = token_vol_id
                elif role in COORD_ROLES:
                    effective_vol_id = target_id
                else:
                    return _response(403, {"error": "Forbidden"})

                action = (body.get("action") or "").upper()
                if not action:
                    return _response(400, {"error": "action is required"})
                res = service.volunteer_action(
                    volunteer_id=effective_vol_id,
                    case_id=body.get("caseId", ""),
                    action=action,
                    lat=body.get("lat"),
                    lon=body.get("lon"),
                    reason=body.get("reason", ""),
                )
                if role == "VOLUNTEER" and res.get("case"):
                    res["case"] = _sanitize_case_for_volunteer(res["case"])
                return _response(200, res)

        # Cases endpoints (scoped for VOLUNTEER)
        if method == "GET" and path == "/cases":
            include_closed = qs.get("includeClosed", "1") != "0"
            cases = service.list_cases(include_closed=include_closed)
            if role in COORD_ROLES:
                return _response(200, {"cases": cases})
            if role == "VOLUNTEER":
                mine = [
                    _sanitize_case_for_volunteer(c)
                    for c in cases
                    if (c.get("currentAssignment") or {}).get("volunteerId") == token_vol_id
                ]
                return _response(200, {"cases": mine})
            return _response(403, {"error": "Forbidden"})

        if m := re.fullmatch(r"/cases/([^/]+)", path):
            if method == "GET":
                detail = service.get_case_detail(m.group(1))
                if not detail:
                    return _response(404, {"error": "Case not found"})
                if role in COORD_ROLES:
                    return _response(200, detail)
                if role == "VOLUNTEER":
                    asg_vol = (detail["case"].get("currentAssignment") or {}).get("volunteerId")
                    if asg_vol != token_vol_id:
                        return _response(403, {"error": "Forbidden: case is not assigned to you"})
                    detail["case"] = _sanitize_case_for_volunteer(detail["case"])
                    return _response(200, detail)
                return _response(403, {"error": "Forbidden"})

        # Shelters endpoints (scoped for SHELTER)
        if method == "GET" and path == "/shelters":
            shelters = service.list_shelters()
            if role in COORD_ROLES:
                return _response(200, {"shelters": shelters})
            if role == "SHELTER":
                return _response(200, {"shelters": [s for s in shelters if s["id"] == token_shelter_id]})
            return _response(403, {"error": "Forbidden"})

        if m := re.fullmatch(r"/shelters/([^/]+)/occupancy", path):
            if method == "POST":
                shl_id = m.group(1)
                if role == "SHELTER" and shl_id != token_shelter_id:
                    return _response(403, {"error": "Forbidden: cannot modify another shelter"})
                if role not in COORD_ROLES and role != "SHELTER":
                    return _response(403, {"error": "Forbidden"})
                return _response(
                    200,
                    {
                        "shelter": service.adjust_shelter_occupancy(
                            shl_id,
                            subject_type=body.get("subjectType", "HUMAN"),
                            delta=int(body.get("delta", 0)),
                        )
                    },
                )

        if m := re.fullmatch(r"/shelters/([^/]+)/reserve", path):
            if method == "POST":
                shl_id = m.group(1)
                if role == "SHELTER" and shl_id != token_shelter_id:
                    return _response(403, {"error": "Forbidden: cannot reserve at another shelter"})
                if role not in COORD_ROLES and role != "SHELTER":
                    return _response(403, {"error": "Forbidden"})
                return _response(
                    200,
                    {
                        "reservation": service.reserve_shelter_bed(
                            shl_id,
                            case_id=body.get("caseId"),
                            subject_type=body.get("subjectType", "HUMAN"),
                        )
                    },
                )

        if m := re.fullmatch(r"/shelters/([^/]+)/inventory", path):
            if method == "POST":
                shl_id = m.group(1)
                if role == "SHELTER" and shl_id != token_shelter_id:
                    return _response(403, {"error": "Forbidden: cannot update another shelter's stock"})
                if role not in COORD_ROLES and role != "SHELTER":
                    return _response(403, {"error": "Forbidden"})
                return _response(
                    200,
                    {
                        "shelter": service.adjust_shelter_inventory(
                            shl_id,
                            blanket_delta=int(body.get("blanketDelta", 0) or 0),
                            food_delta=int(body.get("foodDelta", 0) or 0),
                        )
                    },
                )

        # Dashboard (COORDINATOR/SENIOR full, SHELTER scoped)
        if method == "GET" and path == "/dashboard":
            if role in COORD_ROLES:
                return _response(200, service.get_dashboard(public_mode=False))
            if role == "SHELTER":
                dash = service.get_dashboard(public_mode=False)
                dash["shelters"] = [s for s in dash["shelters"] if s["id"] == token_shelter_id]
                dash["reports"] = []
                dash["cases"] = []
                dash["needsAttention"] = []
                dash["volunteers"] = []
                return _response(200, dash)
            return _response(403, {"error": "Forbidden"})

        # Coordinator / Senior only endpoints below
        if role not in COORD_ROLES:
            return _response(403, {"error": "Forbidden: Coordinator or Senior role required"})

        if method == "GET" and path == "/reports":
            return _response(200, {"reports": service.list_reports()})

        if m := re.fullmatch(r"/reports/([^/]+)", path):
            if method == "GET":
                rep = service.get_report(m.group(1))
                return _response(200, {"report": rep}) if rep else _response(404, {"error": "Report not found"})

        if m := re.fullmatch(r"/reports/([^/]+)/verify", path):
            if method == "POST":
                return _response(200, service.verify_report(m.group(1), actor=actor, reason=body.get("reason", "Verified by coordinator")))

        if m := re.fullmatch(r"/reports/([^/]+)/reject", path):
            if method == "POST":
                return _response(200, {"report": service.reject_report(m.group(1), actor=actor, reason=body.get("reason", ""))})

        if m := re.fullmatch(r"/reports/([^/]+)/request-info", path):
            if method == "POST":
                return _response(200, {"report": service.request_info_report(m.group(1), actor=actor, note=body.get("note", ""))})

        if m := re.fullmatch(r"/reports/([^/]+)/merge", path):
            if method == "POST":
                target_id = body.get("targetId")
                if not target_id:
                    return _response(400, {"error": "targetId is required"})
                return _response(200, service.merge_report(m.group(1), target_id, actor=actor))

        if m := re.fullmatch(r"/cases/([^/]+)/candidates", path):
            if method == "GET":
                return _response(200, service.get_dispatch_candidates(m.group(1)))

        if m := re.fullmatch(r"/cases/([^/]+)/dispatch", path):
            if method == "POST":
                vol_id = body.get("volunteerId")
                if not vol_id:
                    return _response(400, {"error": "volunteerId is required"})
                return _response(
                    200,
                    service.dispatch_case(
                        m.group(1),
                        volunteer_id=vol_id,
                        backup_volunteer_id=body.get("backupVolunteerId"),
                        shelter_id=body.get("shelterId"),
                        deduct_blankets=int(body.get("deductBlankets", 0) or 0),
                        deduct_food=int(body.get("deductFood", 0) or 0),
                        expected_version=body.get("version"),
                        actor=actor,
                    ),
                )

        if m := re.fullmatch(r"/cases/([^/]+)/transition", path):
            if method == "POST":
                to_state = body.get("toState")
                if not to_state:
                    return _response(400, {"error": "toState is required"})
                return _response(
                    200,
                    service.transition_case_state(
                        m.group(1),
                        to_state=to_state,
                        actor=actor,
                        reason=body.get("reason", ""),
                        expected_version=body.get("version"),
                    ),
                )

        if m := re.fullmatch(r"/cases/([^/]+)/escalate-112", path):
            if method == "POST":
                return _response(200, service.escalate_112(m.group(1), actor=actor))

        if m := re.fullmatch(r"/cases/([^/]+)/simulate-timeout", path):
            if method == "POST":
                return _response(200, service.run_sla_sweep(force_case_id=m.group(1)))

        if method == "POST" and path == "/weather/poll":
            return _response(200, {"weather": service.poll_weather_sachet()})

        if method == "POST" and path == "/weather/mode":
            return _response(
                200,
                {
                    "weather": service.set_weather_mode(
                        mode=body.get("mode", "SEVERE"),
                        manual_override=bool(body.get("manualOverride", True)),
                    )
                },
            )

        if method == "POST" and path == "/ops/seed":
            return _response(200, {"seeded": service.seed_database()})

        if method == "POST" and path == "/ops/demo-scenario":
            return _response(200, service.inject_demo_scenario())

        if method == "POST" and path == "/ops/sla-sweep":
            return _response(200, service.run_sla_sweep())

        return _response(404, {"error": "Not found", "method": method, "path": path})

    except KeyError as exc:
        return _response(404, {"error": str(exc)})
    except (InvalidTransitionError, ValueError) as exc:
        return _response(400, {"error": str(exc)})
    except Exception as exc:
        return _response(500, {"error": f"Internal error: {exc}"})


def lambda_handler(event: dict[str, Any], context: object) -> dict[str, Any]:
    return route_request(event)
