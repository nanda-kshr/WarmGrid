import json
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))
os.environ.setdefault("LOCAL_STORE_PATH", str(Path(__file__).resolve().parent / ".local_store.json"))

from src import service
from src.handlers.api import route_request


class LocalHandler(BaseHTTPRequestHandler):
    def _handle(self) -> None:
        parsed = urlparse(self.path)
        length = int(self.headers.get("Content-Length", "0") or "0")
        body = self.rfile.read(length).decode("utf-8") if length > 0 else ""
        qs = {k: v[0] for k, v in parse_qs(parsed.query).items()}
        event = {
            "rawPath": parsed.path,
            "queryStringParameters": qs,
            "headers": {k: v for k, v in self.headers.items()},
            "requestContext": {"http": {"method": self.command}},
            "body": body,
        }
        res = route_request(event)
        self.send_response(res["statusCode"])
        for k, v in res.get("headers", {}).items():
            self.send_header(k, v)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "authorization,content-type,idempotency-key,x-idempotency-key,x-actor-role,x-actor-id")
        self.end_headers()
        self.wfile.write(res["body"].encode("utf-8"))

    def do_GET(self) -> None:
        self._handle()

    def do_POST(self) -> None:
        self._handle()

    def do_PUT(self) -> None:
        self._handle()

    def do_PATCH(self) -> None:
        self._handle()

    def do_OPTIONS(self) -> None:
        self._handle()


if __name__ == "__main__":
    if not service.list_volunteers():
        service.seed_database()
        print("Seeded local WinterRescue dataset.")
    port = int(os.environ.get("PORT", "8000"))
    print(f"WinterRescue local API running on http://127.0.0.1:{port}")
    ThreadingHTTPServer(("127.0.0.1", port), LocalHandler).serve_forever()
