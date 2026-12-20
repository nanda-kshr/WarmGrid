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


def main() -> None:
    api_url = os.environ.get("API_URL")
    if api_url:
        token = os.environ.get("API_TOKEN") or _login(
            api_url,
            os.environ.get("DEMO_EMAIL", "coordinator@demo.in"),
            os.environ.get("DEMO_PASSWORD", "Demo@123"),
        )
        req = urllib.request.Request(
            f"{api_url.rstrip('/')}/ops/seed",
            method="POST",
            data=b"{}",
            headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"},
        )
        with urllib.request.urlopen(req, timeout=20) as resp:
            print(resp.read().decode("utf-8"))
        return

    os.environ.setdefault("LOCAL_STORE_PATH", str(Path(__file__).resolve().parents[1] / ".local_store.json"))
    from src import service

    res = service.seed_database()
    print(json.dumps({"ok": True, "mode": "local", "seeded": res}, indent=2))


if __name__ == "__main__":
    main()
