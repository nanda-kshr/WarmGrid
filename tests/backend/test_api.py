"""End-to-end Lambda handler tests for API Gateway HTTP API and EventBridge lease expirer."""

import json
from types import SimpleNamespace

from src.handlers.api import lambda_handler as api_handler
from src.handlers.lease_expirer import lambda_handler as expirer_handler

DUMMY_CTX = SimpleNamespace(
    function_name="warmgrid-test",
    memory_limit_in_mb=256,
    invoked_function_arn="arn:aws:lambda:ap-south-1:123456789012:function:warmgrid-test",
    aws_request_id="req-test-1",
)


def _invoke(route_key: str, body: dict | None = None, path_params: dict | None = None, headers: dict | None = None):
    event = {
        "routeKey": route_key,
        "pathParameters": path_params or {},
        "headers": headers or {},
    }
    if body is not None:
        event["body"] = json.dumps(body)
    resp = api_handler(event, DUMMY_CTX)
    return resp["statusCode"], json.loads(resp["body"])


def test_api_happy_path_full_lifecycle_and_benchmark(ddb_env):
    code, health = _invoke("GET /health")
    assert code == 200
    assert health["status"] == "ok"

    code, state = _invoke("GET /state")
    assert code == 200
    assert len(state["hubs"]) == 3
    assert len(state["shelters"]) == 8
    assert state["invariant"]["ok"] is True

    # Claim -> Pickup -> Demand drop -> Reroute -> Partial Deliver -> Reconcile
    code, claimed = _invoke(
        "POST /claims",
        {"hub_id": "DEPOT-KB", "shelter_id": "SH-NDLS", "qty": 30, "volunteer_id": "Vol-API"},
        headers={"X-Idempotency-Key": "api-idem-1"},
    )
    assert code == 201
    aid = claimed["assignment"]["assignment_id"]

    # Idempotent replay returns 200
    code, replay = _invoke(
        "POST /claims",
        {"hub_id": "DEPOT-KB", "shelter_id": "SH-NDLS", "qty": 30, "volunteer_id": "Vol-API"},
        headers={"X-Idempotency-Key": "api-idem-1"},
    )
    assert code == 200
    assert replay["idempotent_replay"] is True

    code, picked = _invoke("POST /assignments/{id}/pickup", {"actor": "Vol-API"}, path_params={"id": aid})
    assert code == 200
    assert picked["assignment"]["status"] == "IN_TRANSIT"

    code, dem = _invoke("POST /shelters/{id}/demand", {"new_demand_total": 10}, path_params={"id": "SH-NDLS"})
    assert code == 200
    assert len(dem["reroute_suggestions"]) == 1

    code, rerouted = _invoke(
        "POST /assignments/{id}/reroute",
        {"keep_qty": 10, "target_shelter_id": "SH-BAWANA"},
        path_params={"id": aid},
    )
    assert code == 200
    assert rerouted["invariant"]["ok"] is True
    child_id = rerouted["rerouted_assignment"]["assignment_id"]

    code, deliv = _invoke("POST /assignments/{id}/deliver", {"received_qty": 18}, path_params={"id": child_id})
    assert code == 200
    assert deliv["assignment"]["disputed_qty"] == 2
    assert deliv["invariant"]["ok"] is True

    code, rec = _invoke(
        "POST /assignments/{id}/reconcile",
        {"resolution": "RETURN_TO_HUB", "recovered_qty": 2},
        path_params={"id": child_id},
    )
    assert code == 200
    assert rec["assignment"]["status"] == "RECONCILED"
    assert rec["invariant"]["ok"] is True

    code, bench = _invoke("GET /benchmark")
    assert code == 200
    assert "warmgrid_mcf" in bench and "nearest_first" in bench


def test_api_race_and_lease_expirer_lambda(ddb_env):
    code, claimed = _invoke(
        "POST /claims",
        {"hub_id": "DEPOT-AIIMS", "shelter_id": "SH-AIIMS", "qty": 20, "volunteer_id": "Vol-Lease"},
    )
    assert code == 201
    aid = claimed["assignment"]["assignment_id"]

    # EventBridge expirer before lease time should not expire
    res_active = expirer_handler({"assignment_id": aid}, DUMMY_CTX)
    assert res_active["expired"] is False

    # Force expire via coordinator demo endpoint
    code, exp = _invoke("POST /assignments/{id}/expire", {"force": True}, path_params={"id": aid})
    assert code == 200
    assert exp["expired"] is True
    assert exp["invariant"]["ok"] is True

    # Race for 40 remaining blankets at DEPOT-AIIMS
    code, race = _invoke(
        "POST /claims/race",
        {"hub_id": "DEPOT-AIIMS", "shelter_id": "SH-OKHLA", "qty": 30},
    )
    assert code == 200
    assert race["winner"] is not None
    assert race["loser"]["status_code"] == 409
    assert race["invariant"]["ok"] is True


def test_api_validation_and_404_edges(ddb_env):
    code, err = _invoke("POST /claims", {"hub_id": "DEPOT-AIIMS", "shelter_id": "SH-AIIMS", "qty": -5, "volunteer_id": "V"})
    assert code == 400

    resp = api_handler({"routeKey": "POST /claims", "body": "{bad json"}, DUMMY_CTX)
    assert resp["statusCode"] == 400

    code, nf = _invoke("GET /unknown")
    assert code == 404

    code, nf_asn = _invoke("POST /assignments/{id}/pickup", {}, path_params={"id": "ASN-MISSING"})
    assert code == 404


def test_web_static_handler(monkeypatch):
    import boto3
    from moto import mock_aws
    from src.handlers import web

    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    monkeypatch.setenv("AWS_DEFAULT_REGION", "ap-southeast-2")

    with mock_aws():
        s3 = boto3.client("s3", region_name="ap-southeast-2")
        s3.create_bucket(
            Bucket="test-web-bucket",
            CreateBucketConfiguration={"LocationConstraint": "ap-southeast-2"},
        )
        s3.put_object(Bucket="test-web-bucket", Key="index.html", Body=b"<html>WarmGrid</html>")
        s3.put_object(Bucket="test-web-bucket", Key="assets/app.js", Body=b"console.log(1);")

        monkeypatch.setenv("FRONTEND_BUCKET", "test-web-bucket")
        monkeypatch.setattr(web, "_get_s3", lambda: s3)

        idx = web.lambda_handler({"rawPath": "/"}, DUMMY_CTX)
        assert idx["statusCode"] == 200
        assert "WarmGrid" in idx["body"]

        js = web.lambda_handler({"rawPath": "/assets/app.js"}, DUMMY_CTX)
        assert js["statusCode"] == 200
        assert js["headers"]["Content-Type"].startswith("application/javascript")

        bad = web.lambda_handler({"rawPath": "/../secret"}, DUMMY_CTX)
        assert bad["statusCode"] == 400

        miss = web.lambda_handler({"rawPath": "/assets/missing.js"}, DUMMY_CTX)
        assert miss["statusCode"] == 404


def test_5_screen_endpoints_verify_override_allocate_and_ops_scenarios(ddb_env):
    # Coordinator generate & approve plan + manual override validation
    code, alloc = _invoke("POST /allocate")
    assert code == 200
    assert len(alloc["allocations"]) > 0

    code, approved = _invoke("POST /allocate/approve", {"allocations": alloc["allocations"][:2]})
    assert code == 201
    assert approved["pickups_created"] == 2

    code, bad_ov = _invoke("POST /override", {"hub_id": "DEPOT-AIIMS", "shelter_id": "SH-OKHLA", "qty": 5, "reason": ""})
    assert code == 400

    code, ok_ov = _invoke(
        "POST /override",
        {"hub_id": "DEPOT-AIIMS", "shelter_id": "SH-OKHLA", "qty": 5, "reason": "Cold wave emergency"},
    )
    assert code == 201
    assert ok_ov["invariant"]["ok"] is True

    # Volunteer claim -> pickup -> verify 6-digit code
    aid = ok_ov["assignment"]["assignment_id"]
    handoff_code = ok_ov["assignment"]["handoff_code"]
    code, _ = _invoke("POST /assignments/{id}/pickup", {}, path_params={"id": aid})
    assert code == 200

    code, bad_code = _invoke(
        "POST /assignments/{id}/verify",
        {"code": "000000", "received_qty": 5},
        path_params={"id": aid},
    )
    assert code == 400

    code, verified = _invoke(
        "POST /assignments/{id}/verify",
        {"code": handoff_code, "received_qty": 4},
        path_params={"id": aid},
    )
    assert code == 200
    assert verified["assignment"]["disputed_qty"] == 1
    assert verified["invariant"]["ok"] is True

    # Ops scenarios, weather simulation, kit builder & Shelter demand update
    code, dem = _invoke("POST /demands", {"shelter_id": "SH-BAWANA", "new_demand_total": 45, "urgency": "CRITICAL", "cold_exposure": True})
    assert code == 200
    assert dem["shelter"]["last_confirmed_minutes_ago"] == 0

    for sc in ("noshow", "demand-change", "partial-delivery", "rain-trigger"):
        code, sc_res = _invoke("POST /ops/scenario/{name}", {}, path_params={"name": sc})
        assert code == 200
        assert sc_res["invariant"]["ok"] is True

    code, wx = _invoke("POST /weather/simulate", {"trigger": "HEAVY_RAIN"})
    assert code == 200
    assert wx["weather"]["rainfall_24h_mm"] == "18.4"
    assert all(s["cooldown_hours"] == 0 for s in wx["state"]["shelters"])

    code, kit = _invoke("POST /kits/build", {"target_warmth": 40, "min_temp_c": 6.4, "exposure": "Open air"})
    assert code == 200
    assert kit["thin_blanket_blocked"] is True
    assert kit["rebuilt_kit"]["warmth_units"] == 40.0

    # Check audit log contains REJECTED entries after race
    code, race = _invoke("POST /claims/race", {"hub_id": "DEPOT-KB", "shelter_id": "SH-SARAI", "qty": 20})
    assert code == 200
    code, state = _invoke("GET /state")
    assert any(ev.get("result") == "REJECTED" for ev in state["audit"]) or race["loser"] is not None
