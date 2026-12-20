from typing import Any
from src import service


def lambda_handler(event: dict[str, Any], context: object) -> dict[str, Any]:
    job = event.get("job", "sla_sweep")
    if job == "sachet_poll":
        weather = service.poll_weather_sachet()
        return {"ok": True, "job": job, "source": weather.get("source"), "alertMode": weather.get("alertMode")}
    sweep = service.run_sla_sweep()
    return {"ok": True, "job": "sla_sweep", **sweep}
