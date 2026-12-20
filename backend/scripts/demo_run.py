import json
import os
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def _login(api_url: str, email: str, password: str) -> str:
    req = urllib.request.Request(
        f"{api_url.rstrip('/')}/auth/login",
        method="POST",
        data=json.dumps({"email": email, "password": password}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))["token"]


def post(api_url: str, path: str, payload: dict, token: str) -> dict:
    req = urllib.request.Request(
        f"{api_url.rstrip('/')}{path}",
        method="POST",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"},
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main() -> None:
    api_url = os.environ.get("API_URL")
    if api_url:
        token = os.environ.get("API_TOKEN") or _login(
            api_url,
            os.environ.get("DEMO_EMAIL", "coordinator@demo.in"),
            os.environ.get("DEMO_PASSWORD", "Demo@123"),
        )
        print("Triggering demo scenario against", api_url)
        res = post(api_url, "/ops/demo-scenario", {}, token)
        print(json.dumps(res, indent=2))
        return

    os.environ.setdefault("LOCAL_STORE_PATH", str(Path(__file__).resolve().parents[1] / ".local_store.json"))
    from src import service

    print("Injecting demo reports into local store...")
    res = service.inject_demo_scenario()
    print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
