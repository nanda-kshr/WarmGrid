import json
import os
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def main() -> None:
    api_url = os.environ.get("API_URL")
    if api_url:
        req = urllib.request.Request(f"{api_url.rstrip('/')}/ops/seed", method="POST", data=b"{}", headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=20) as resp:
            print(resp.read().decode("utf-8"))
        return

    os.environ.setdefault("LOCAL_STORE_PATH", str(Path(__file__).resolve().parents[1] / ".local_store.json"))
    from src import service

    res = service.seed_database()
    print(json.dumps({"ok": True, "mode": "local", "seeded": res}, indent=2))


if __name__ == "__main__":
    main()
