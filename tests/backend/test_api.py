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
        {"hub_id": "HUB-CENTRAL", "shelter_id": "SH-NDLS", "qty": 30, "volunteer_id": "Vol-API"},
        headers={"X-Idempotency-Key": "api-idem-1"},
    )
    assert code == 201
    aid = claimed["assignment"]["assignment_id"]

    # Idempotent replay returns 200
    code, replay = _invoke(
        "POST /claims",
        {"hub_id": "HUB-CENTRAL", "shelter_id": "SH-NDLS", "qty": 30, "volunteer_id": "Vol-API"},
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
        {"hub_id": "HUB-SOUTH", "shelter_id": "SH-AIIMS", "qty": 20, "volunteer_id": "Vol-Lease"},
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

    # Race for 40 remaining blankets at HUB-SOUTH
    code, race = _invoke(
        "POST /claims/race",
        {"hub_id": "HUB-SOUTH", "shelter_id": "SH-OKHLA", "qty": 30},
    )
    assert code == 200
    assert race["winner"] is not None
    assert race["loser"]["status_code"] == 409
    assert race["invariant"]["ok"] is True


def test_api_validation_and_404_edges(ddb_env):
    code, err = _invoke("POST /claims", {"hub_id": "HUB-SOUTH", "shelter_id": "SH-AIIMS", "qty": -5, "volunteer_id": "V"})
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
