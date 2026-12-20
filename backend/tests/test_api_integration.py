import json
import os
import sys
import tempfile
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from src.db import reset_store_singleton
from src.handlers.api import route_request


def call(method: str, path: str, body: dict | None = None, headers: dict | None = None) -> tuple[int, dict]:
    ev = {
        "rawPath": path,
        "requestContext": {"http": {"method": method}},
        "headers": {"Content-Type": "application/json", **(headers or {})},
        "body": json.dumps(body) if body is not None else "",
    }
    res = route_request(ev)
    return res["statusCode"], json.loads(res["body"])


class ApiIntegrationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.NamedTemporaryFile(suffix=".json", delete=False)
        self.tmp.close()
        os.environ["LOCAL_STORE_PATH"] = self.tmp.name
        reset_store_singleton()
        status, _ = call("POST", "/ops/seed", {})
        self.assertEqual(status, 200)

    def tearDown(self) -> None:
        reset_store_singleton()
        os.environ.pop("LOCAL_STORE_PATH", None)
        if os.path.exists(self.tmp.name):
            os.unlink(self.tmp.name)

    def test_end_to_end_demo_flow(self) -> None:
        # 1. Submit Hindi report with Idempotency-Key
        status, body = call(
            "POST",
            "/reports",
            {
                "category": "PERSON_COLD",
                "description": "इंडिया गेट के पास एक बुजुर्ग व्यक्ति ठंड में बेहोश पड़ा है",
                "lat": 28.6130,
                "lon": 77.2296,
                "phone": "+91-9811112222",
                "hasPhoto": True,
                "exposureHours": 4.0,
            },
            headers={"Idempotency-Key": "demo-idem-1"},
        )
        self.assertEqual(status, 201)
        rep = body["report"]
        self.assertIn("India Gate", rep["translatedText"])
        self.assertEqual(rep["priorityBand"], "P0")
        self.assertGreaterEqual(len(rep["possibleDuplicates"]), 1)

        # Replay with same idempotency key returns 200 without duplicating
        status2, body2 = call(
            "POST",
            "/reports",
            {
                "category": "PERSON_COLD",
                "description": "ignored",
                "lat": 28.6130,
                "lon": 77.2296,
            },
            headers={"Idempotency-Key": "demo-idem-1"},
        )
        self.assertEqual(status2, 200)
        self.assertTrue(body2["idempotentReplay"])
        self.assertEqual(body2["report"]["id"], rep["id"])

        # 2. Merge duplicate seeded report into new report and check priority increases
        old_score = rep["priorityScore"]
        status_m, body_m = call("POST", "/reports/REP-SEED-102/merge", {"targetId": rep["id"]})
        self.assertEqual(status_m, 200)
        self.assertEqual(body_m["mergedSource"]["status"], "MERGED")
        self.assertGreater(body_m["updatedTarget"]["priorityScore"], old_score)

        # 3. Verify report -> creates case
        status_v, body_v = call("POST", f"/reports/{rep['id']}/verify", {"reason": "Confirmed"})
        self.assertEqual(status_v, 200)
        case_id = body_v["case"]["id"]
        self.assertEqual(body_v["case"]["status"], "VERIFIED")

        # 4. Reject without reason returns 400
        status_r, _ = call("POST", "/reports/REP-SEED-103/reject", {"reason": ""})
        self.assertEqual(status_r, 400)

        # 5. Dispatch injured animal report -> nearest human-only volunteer is rejected!
        status_va, body_va = call("POST", "/reports/REP-SEED-103/verify", {"reason": "Confirmed dog"})
        self.assertEqual(status_va, 200)
        animal_case_id = body_va["case"]["id"]
        status_c, cand = call("GET", f"/cases/{animal_case_id}/candidates")
        self.assertEqual(status_c, 200)
        rej = {r["volunteerId"]: r for r in cand["rejected"]}
        self.assertIn("VOL-01", rej)
        self.assertIn("ANIMAL_HANDLER", rej["VOL-01"]["primaryReason"])

        primary = cand["eligible"][0]["volunteerId"]
        backup = cand["eligible"][1]["volunteerId"]

        # Dispatch primary + backup + reserve animal shelter bed
        status_d, disp = call(
            "POST",
            f"/cases/{animal_case_id}/dispatch",
            {
                "volunteerId": primary,
                "backupVolunteerId": backup,
                "shelterId": "SHL-05",
                "deductBlankets": 2,
            },
        )
        self.assertEqual(status_d, 200)
        self.assertEqual(disp["case"]["status"], "OFFERED")
        self.assertIsNotNone(disp["reservation"])

        # 6. Simulate timeout -> auto-reassigns to backup & flags SLA breach
        status_t, tout = call("POST", f"/cases/{animal_case_id}/simulate-timeout", {})
        self.assertEqual(status_t, 200)
        self.assertEqual(tout["reassigned"][0]["newVolunteerId"], backup)

        status_det, det = call("GET", f"/cases/{animal_case_id}")
        self.assertEqual(status_det, 200)
        self.assertTrue(det["case"]["slaBreached"])
        self.assertEqual(det["case"]["currentAssignment"]["volunteerId"], backup)

        # 7. Backup volunteer accepts & resolves
        status_acc, _ = call("POST", f"/volunteers/{backup}/action", {"caseId": animal_case_id, "action": "ACCEPT"})
        self.assertEqual(status_acc, 200)
        for st in ("EN_ROUTE", "ON_SCENE", "RESCUED", "RESOLVED"):
            st_code, _ = call("POST", f"/volunteers/{backup}/action", {"caseId": animal_case_id, "action": st})
            self.assertEqual(st_code, 200)

        # 8. Escalate P0 case to 112
        status_112, esc = call("POST", f"/cases/{case_id}/escalate-112", {})
        self.assertEqual(status_112, 200)
        self.assertEqual(esc["telHref"], "tel:112")
        self.assertTrue(esc["case"]["escalated112"])


if __name__ == "__main__":
    unittest.main()
