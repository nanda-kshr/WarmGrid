"""Tests for Ridge Regression ML surge forecaster and Hinglish/Hindi field triage."""

import json
from types import SimpleNamespace

from src.handlers.api import lambda_handler as api_handler
from src.warmgrid.field_triage import parse_field_note
from src.warmgrid.ml_forecaster import forecast_all_sites, get_trained_model

CTX = SimpleNamespace(
    function_name="warmgrid-test",
    memory_limit_in_mb=256,
    invoked_function_arn="arn:aws:lambda:ap-southeast-2:123456789012:function:warmgrid-test",
    aws_request_id="req-ml-1",
)


def test_ml_ridge_model_learns_cold_rain_staleness_weights_and_cv_mae():
    model = get_trained_model()
    assert model["cv_folds"] == 5
    assert model["cv_mae_units"] < 3.0
    assert model["cv_r2"] > 0.85
    assert model["weights"]["cold_below_10c"] > 0
    assert model["weights"]["rainfall_mm"] > 0
    assert model["weights"]["staleness_hours"] > 0

    shelters = [
        {
            "shelter_id": "SH-SARAI",
            "node_type": "Shelter",
            "exposure": "Open air",
            "cold_exposure": True,
            "demand_total": 40,
            "last_confirmed_minutes_ago": 72,
            "last_drop_summary": "Meera · 20 units · 48h ago",
        },
        {
            "shelter_id": "SH-AIIMS",
            "node_type": "Hospital edge",
            "exposure": "Subway",
            "cold_exposure": False,
            "demand_total": 35,
            "last_confirmed_minutes_ago": 10,
            "last_drop_summary": "Priya · 30 units · 7h ago",
        },
    ]
    res = forecast_all_sites(shelters, {"min_temp_c": "5.5", "rainfall_24h_mm": "0.0"})
    by_id = {f["shelter_id"]: f for f in res["forecasts"]}
    assert by_id["SH-SARAI"]["predicted_surge_units"] > by_id["SH-AIIMS"]["predicted_surge_units"]


def test_hinglish_field_triage_parser(ddb_env):
    state_resp = api_handler({"routeKey": "GET /state"}, CTX)
    shelters = json.loads(state_resp["body"])["shelters"]

    # Case 1: Hinglish reduction -> mid-route demand drop
    drop = parse_field_note("Okhla tent mein kisi NGO ne 20 de diye, ab sirf 10 chahiye", shelters)
    assert drop["shelter_id"] == "SH-OKHLA"
    assert drop["proposed_demand_total"] == 10
    assert drop["intent"] == "DEMAND_DROP_REROUTE_CHECK"

    # Case 2: Rain wet bedding + surge
    surge = parse_field_note("Sarai Pipal Thala mein barish se 15 kambal bheeg gaye, 25 aur aaye", shelters)
    assert surge["shelter_id"] == "SH-SARAI"
    assert surge["wet_bedding_detected"] is True
    assert surge["proposed_urgency"] == "CRITICAL"
    assert surge["proposed_demand_total"] > 40

    # API endpoint checks
    r1 = api_handler({"routeKey": "GET /ml/forecast"}, CTX)
    assert r1["statusCode"] == 200
    assert len(json.loads(r1["body"])["forecasts"]) == 8

    r2 = api_handler(
        {"routeKey": "POST /triage/parse", "body": json.dumps({"message": "Bawana mein 10 extra chahiye"})},
        CTX,
    )
    assert r2["statusCode"] == 200
    assert json.loads(r2["body"])["shelter_id"] == "SH-BAWANA"

    r_bad = api_handler(
        {"routeKey": "POST /triage/parse", "body": json.dumps({"message": "random unknown place 10"})},
        CTX,
    )
    assert r_bad["statusCode"] == 400
