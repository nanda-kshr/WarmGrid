import json
import os
import sys
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def post(api_url: str, path: str, payload: dict) -> dict:
    req = urllib.request.Request(
        f"{api_url.rstrip('/')}{path}",
        method="POST",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main() -> None:
    api_url = os.environ.get("API_URL")
    if api_url:
        print("Triggering demo scenario against", api_url)
        res = post(api_url, "/ops/demo-scenario", {})
        print(json.dumps(res, indent=2))
        return

    os.environ.setdefault("LOCAL_STORE_PATH", str(Path(__file__).resolve().parents[1] / ".local_store.json"))
    from src import service

    print("Injecting demo reports into local store...")
    res = service.inject_demo_scenario()
    print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
