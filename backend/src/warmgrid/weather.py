"""Live Delhi weather fetcher via Open-Meteo with deterministic fallback to REPLAY mode."""

import json
import os
import urllib.request
from typing import Any

from .db import from_ddb, get_table, new_id, new_txn_id, query_gsi1, shelter_pk, sku_sk, utc_now
from .config import DEFAULT_SKU

OPEN_METEO_URL = (
    "https://api.open-meteo.com/v1/forecast"
    "?latitude=28.6139&longitude=77.2090"
    "&current=temperature_2m,precipitation,weather_code"
    "&daily=temperature_2m_min,precipitation_sum"
    "&timezone=Asia%2FKolkata&forecast_days=1"
)


def _interpret_wmo(code: int, min_temp: float, rain_mm: float) -> str:
    if rain_mm >= 2.0 or (51 <= code <= 99):
        return "Rain + Wet Bedding Risk"
    if code in (45, 48):
        return "Dense Fog · Rail Corridor Surge"
    if min_temp < 8.0:
        return "Cold Day Alert (< 8 °C)"
    if min_temp < 12.0:
        return "Chilly Night Watch"
    return "Clear Winter Night"


def fetch_open_meteo_delhi(timeout_sec: float = 3.0) -> dict[str, Any]:
    """Fetch current & daily forecast for New Delhi from Open-Meteo (free, no API key)."""
    if os.environ.get("WARMGRID_DISABLE_LIVE_WEATHER") == "1":
        raise RuntimeError("Live weather disabled by environment")

    req = urllib.request.Request(OPEN_METEO_URL, headers={"User-Agent": "WarmGrid/1.0"})
    with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
        data = json.loads(resp.read().decode("utf-8"))

    current = data.get("current") or {}
    daily = data.get("daily") or {}
    min_temps = daily.get("temperature_2m_min") or [current.get("temperature_2m", 8.0)]
    rain_sums = daily.get("precipitation_sum") or [current.get("precipitation", 0.0)]

    min_temp = round(float(min_temps[0]), 1)
    curr_temp = round(float(current.get("temperature_2m", min_temp)), 1)
    rain_mm = round(float(rain_sums[0]), 1)
    wmo_code = int(current.get("weather_code", 0))

    return {
        "min_temp_c": str(min_temp),
        "current_temp_c": str(curr_temp),
        "rainfall_24h_mm": str(rain_mm),
        "weather_code": wmo_code,
        "alert": _interpret_wmo(wmo_code, min_temp, rain_mm),
    }


def sync_live_weather(table=None, fetcher=None) -> dict:
    """Fetch live Delhi weather and update WEATHER#CURRENT; falls back cleanly to REPLAY."""
    tbl = table or get_table()
    fetch_fn = fetcher or fetch_open_meteo_delhi
    now_iso = utc_now().isoformat()
    ts_label = utc_now().strftime("%d %b %H:%M UTC")

    existing_raw = tbl.get_item(Key={"PK": "WEATHER#CURRENT", "SK": "STATE"}).get("Item")
    existing = from_ddb(existing_raw) if existing_raw else {}

    try:
        live = fetch_fn()
    except Exception as exc:
        fallback = existing or {
            "PK": "WEATHER#CURRENT",
            "SK": "STATE",
            "GSI1PK": "ENTITY#WEATHER",
            "GSI1SK": "CURRENT",
            "entity_type": "WEATHER",
            "min_temp_c": "6.4",
            "rainfall_24h_mm": "0.0",
            "alert": "Cold Day Alert",
            "mode": "REPLAY",
            "thin_blanket_blocked": True,
            "triggers": [],
        }
        fallback["mode"] = "REPLAY"
        fallback["fallback_reason"] = str(exc)
        return fallback

    min_temp = float(live["min_temp_c"])
    rain_mm = float(live["rainfall_24h_mm"])
    wmo_code = int(live["weather_code"])

    triggers = []
    if min_temp < 8.0:
        triggers.append({
            "code": "PRE_SURGE_48H",
            "timestamp": ts_label,
            "impact": f"Live Delhi forecast {min_temp} °C (< 8 °C): thin charity blankets blocked; wool 2 kg + mat enforced.",
        })
    if rain_mm >= 2.0 or (51 <= wmo_code <= 99):
        triggers.append({
            "code": "RAIN_DAMAGE_RESET",
            "timestamp": ts_label,
            "impact": f"Live rainfall {rain_mm} mm: cooldowns cleared and tarpaulin priority boosted.",
        })
        for s in query_gsi1("ENTITY#SHELTER", table=tbl):
            tbl.update_item(
                Key={"PK": shelter_pk(s["shelter_id"]), "SK": sku_sk(s.get("sku", DEFAULT_SKU))},
                UpdateExpression="SET cooldown_hours = :z, cold_exposure = :t, updated_at = :now",
                ExpressionAttributeValues={":z": 0, ":t": True, ":now": now_iso},
            )
    if wmo_code in (45, 48):
        triggers.append({
            "code": "FOG_RAIL_SURGE",
            "timestamp": ts_label,
            "impact": "Live Delhi fog code detected: rail corridor priorities boosted.",
        })
    if not triggers:
        triggers.append({
            "code": "LIVE_METEO_OK",
            "timestamp": ts_label,
            "impact": f"Open-Meteo Delhi live sync: {live['current_temp_c']} °C now, min {min_temp} °C, rain {rain_mm} mm.",
        })

    weather_item = {
        "PK": "WEATHER#CURRENT",
        "SK": "STATE",
        "GSI1PK": "ENTITY#WEATHER",
        "GSI1SK": "CURRENT",
        "entity_type": "WEATHER",
        "min_temp_c": live["min_temp_c"],
        "current_temp_c": live["current_temp_c"],
        "rainfall_24h_mm": live["rainfall_24h_mm"],
        "weather_code": wmo_code,
        "alert": live["alert"],
        "mode": "LIVE",
        "source": "Open-Meteo (New Delhi)",
        "thin_blanket_blocked": min_temp < 8.0,
        "triggers": triggers[:8],
        "updated_at": now_iso,
    }
    tbl.put_item(Item=weather_item)

    event_id = new_id("EVT")
    tbl.put_item(
        Item={
            "PK": "AUDIT#GLOBAL",
            "SK": f"{now_iso}#{event_id}",
            "GSI1PK": "AUDIT#SYSTEM",
            "GSI1SK": f"{now_iso}#{event_id}",
            "entity_type": "AUDIT",
            "event_id": event_id,
            "txn_id": new_txn_id(),
            "event_type": "WEATHER_LIVE_SYNC",
            "result": "COMMITTED",
            "actor": "open-meteo",
            "sku": DEFAULT_SKU,
            "qty": 0,
            "details": {"min_temp_c": live["min_temp_c"], "rain_mm": live["rainfall_24h_mm"]},
            "created_at": now_iso,
        }
    )
    return weather_item
