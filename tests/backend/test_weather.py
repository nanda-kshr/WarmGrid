"""Unit tests for Open-Meteo live Delhi weather sync and REPLAY fallback."""

from src.warmgrid.weather import sync_live_weather


def test_sync_live_weather_cold_and_rain_triggers(ddb_env):
    table = ddb_env["table"]

    res = sync_live_weather(
        table=table,
        fetcher=lambda: {
            "min_temp_c": "5.8",
            "current_temp_c": "9.1",
            "rainfall_24h_mm": "4.2",
            "weather_code": 61,
            "alert": "Rain + Wet Bedding Risk",
        },
    )
    assert res["mode"] == "LIVE"
    assert res["thin_blanket_blocked"] is True
    codes = [t["code"] for t in res["triggers"]]
    assert "PRE_SURGE_48H" in codes
    assert "RAIN_DAMAGE_RESET" in codes

    # Rain cleared site cooldowns
    aiims = table.get_item(Key={"PK": "SHELTER#SH-AIIMS", "SK": "SKU#THERMAL_BLANKET"})["Item"]
    assert aiims["cooldown_hours"] == 0


def test_sync_live_weather_falls_back_to_replay_on_error(ddb_env):
    table = ddb_env["table"]

    def failing_fetcher():
        raise TimeoutError("Open-Meteo timeout")

    res = sync_live_weather(table=table, fetcher=failing_fetcher)
    assert res["mode"] == "REPLAY"
    assert "timeout" in res["fallback_reason"].lower()
