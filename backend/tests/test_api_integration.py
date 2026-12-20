import json
import os
import sys
import tempfile
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from src.db import reset_store_singleton
from src.domain.auth import reset_rate_limits
from src.handlers.api import route_request


def call(
    method: str,
    path: str,
    body: dict | None = None,
    headers: dict | None = None,
    token: str | None = None,
) -> tuple[int, dict]:
    hdrs = {"Content-Type": "application/json", **(headers or {})}
    if token:
        hdrs["Authorization"] = f"Bearer {token}"
    ev = {
        "rawPath": path,
        "requestContext": {"http": {"method": method, "sourceIp": "127.0.0.1"}},
        "headers": hdrs,
        "body": json.dumps(body) if body is not None else "",
    }
    res = route_request(ev)
    return res["statusCode"], json.loads(res["body"])


class ApiIntegrationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.NamedTemporaryFile(suffix=".json", delete=False)
        self.tmp.close()
        os.environ["LOCAL_STORE_PATH"] = self.tmp.name
        os.environ["JWT_SECRET"] = "test-jwt-secret-12345"
        reset_store_singleton()
        reset_rate_limits()
        status, login_res = call("POST", "/auth/login", {"email": "coordinator@demo.in", "password": "Demo@123"})
        self.assertEqual(status, 200)
        self.coord_token = login_res["token"]
        status, seed_res = call("POST", "/ops/seed", {}, token=self.coord_token)
        self.assertEqual(status, 200)
        self.assertGreaterEqual(seed_res["seeded"]["users"], 23)

    def tearDown(self) -> None:
        reset_store_singleton()
        os.environ.pop("LOCAL_STORE_PATH", None)
        if os.path.exists(self.tmp.name):
            os.unlink(self.tmp.name)

    def _login(self, email: str, password: str = "Demo@123") -> tuple[int, dict]:
        return call("POST", "/auth/login", {"email": email, "password": password})

    def test_auth_login_and_rbac(self) -> None:
        # Failure returns 401 with generic error
        st, err = self._login("coordinator@demo.in", "wrongpass")
        self.assertEqual(st, 401)
        self.assertEqual(err["error"], "Invalid email or password")

        # Protected endpoints return 401 without token
        for path in ("/dashboard", "/reports", "/cases", "/volunteers", "/shelters", "/auth/me"):
            st_no, _ = call("GET", path)
            self.assertEqual(st_no, 401, f"Expected 401 for {path}")

        # Coordinator /auth/me works even after re-seed
        st_me, me = call("GET", "/auth/me", token=self.coord_token)
        self.assertEqual(st_me, 200)
        self.assertEqual(me["user"]["role"], "COORDINATOR")

        # Volunteer login & RBAC
        st_v1, v1 = self._login("vol01@demo.in")
        self.assertEqual(st_v1, 200)
        v1_tok = v1["token"]

        st_v2, v2 = self._login("vol02@demo.in")
        self.assertEqual(st_v2, 200)
        v2_tok = v2["token"]

        # Volunteer cannot access coordinator endpoints (403)
        st_rep, _ = call("GET", "/reports", token=v1_tok)
        self.assertEqual(st_rep, 403)
        st_seed, _ = call("POST", "/ops/seed", {}, token=v1_tok)
        self.assertEqual(st_seed, 403)
        # Volunteer cannot read another volunteer
        st_other, _ = call("GET", "/volunteers/VOL-02", token=v1_tok)
        self.assertEqual(st_other, 403)

        # Shelter login & scoping
        st_s1, s1 = self._login("shelter1@demo.in")
        self.assertEqual(st_s1, 200)
        s1_tok = s1["token"]
        st_ok, _ = call("POST", "/shelters/SHL-01/inventory", {"blanketDelta": 2}, token=s1_tok)
        self.assertEqual(st_ok, 200)
        st_bad, _ = call("POST", "/shelters/SHL-02/inventory", {"blanketDelta": 2}, token=s1_tok)
        self.assertEqual(st_bad, 403)

        # Public report still works without token
        st_pub, rep = call(
            "POST",
            "/reports",
            {
                "category": "PERSON_COLD",
                "description": "Public report without token near India Gate",
                "lat": 28.6130,
                "lon": 77.2296,
            },
        )
        self.assertEqual(st_pub, 201)
        code = rep["report"]["trackingCode"]
        st_tr, tr = call("GET", f"/reports/track/{code}")
        self.assertEqual(st_tr, 200)
        self.assertEqual(tr["item"]["trackingCode"], code)

        # Check phone hidden before Accept and visible after Accept + 403 for wrong volunteer
        st_va, body_va = call("POST", "/reports/REP-SEED-103/verify", {"reason": "Confirmed"}, token=self.coord_token)
        self.assertEqual(st_va, 200)
        cid = body_va["case"]["id"]
        st_d, _ = call(
            "POST",
            f"/cases/{cid}/dispatch",
            {"volunteerId": "VOL-02", "backupVolunteerId": "VOL-03"},
            token=self.coord_token,
        )
        self.assertEqual(st_d, 200)

        # Wrong volunteer (VOL-01) gets 403 on VOL-02's case
        st_wrong, _ = call("GET", f"/cases/{cid}", token=v1_tok)
        self.assertEqual(st_wrong, 403)

        # Assigned volunteer (VOL-02) sees phone=None while OFFERED
        st_off, off = call("GET", f"/cases/{cid}", token=v2_tok)
        self.assertEqual(st_off, 200)
        self.assertIsNone(off["case"]["phone"])

        # After ACCEPT, VOL-02 sees reporter phone
        st_acc, acc = call("POST", "/volunteers/VOL-02/action", {"caseId": cid, "action": "ACCEPT"}, token=v2_tok)
        self.assertEqual(st_acc, 200)
        self.assertEqual(acc["case"]["phone"], "+91-9871100103")

    def test_end_to_end_demo_flow(self) -> None:
        # 1. Submit Hindi report publicly with Idempotency-Key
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
        status_m, body_m = call(
            "POST",
            "/reports/REP-SEED-102/merge",
            {"targetId": rep["id"]},
            token=self.coord_token,
        )
        self.assertEqual(status_m, 200)
        self.assertEqual(body_m["mergedSource"]["status"], "MERGED")
        self.assertGreater(body_m["updatedTarget"]["priorityScore"], old_score)

        # 3. Verify report -> creates case
        status_v, body_v = call(
            "POST",
            f"/reports/{rep['id']}/verify",
            {"reason": "Confirmed"},
            token=self.coord_token,
        )
        self.assertEqual(status_v, 200)
        case_id = body_v["case"]["id"]
        self.assertEqual(body_v["case"]["status"], "VERIFIED")

        # 4. Reject without reason returns 400
        status_r, _ = call(
            "POST",
            "/reports/REP-SEED-103/reject",
            {"reason": ""},
            token=self.coord_token,
        )
        self.assertEqual(status_r, 400)

        # 5. Dispatch injured animal report -> nearest human-only volunteer is rejected!
        status_va, body_va = call(
            "POST",
            "/reports/REP-SEED-103/verify",
            {"reason": "Confirmed dog"},
            token=self.coord_token,
        )
        self.assertEqual(status_va, 200)
        animal_case_id = body_va["case"]["id"]
        status_c, cand = call("GET", f"/cases/{animal_case_id}/candidates", token=self.coord_token)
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
            token=self.coord_token,
        )
        self.assertEqual(status_d, 200)
        self.assertEqual(disp["case"]["status"], "OFFERED")
        self.assertIsNotNone(disp["reservation"])

        # 6. Simulate timeout -> auto-reassigns to backup & flags SLA breach
        status_t, tout = call(
            "POST",
            f"/cases/{animal_case_id}/simulate-timeout",
            {},
            token=self.coord_token,
        )
        self.assertEqual(status_t, 200)
        self.assertEqual(tout["reassigned"][0]["newVolunteerId"], backup)

        status_det, det = call("GET", f"/cases/{animal_case_id}", token=self.coord_token)
        self.assertEqual(status_det, 200)
        self.assertTrue(det["case"]["slaBreached"])
        self.assertEqual(det["case"]["currentAssignment"]["volunteerId"], backup)

        # 7. Backup volunteer accepts & resolves
        status_acc, _ = call(
            "POST",
            f"/volunteers/{backup}/action",
            {"caseId": animal_case_id, "action": "ACCEPT"},
            token=self.coord_token,
        )
        self.assertEqual(status_acc, 200)
        for st in ("EN_ROUTE", "ON_SCENE", "RESCUED", "RESOLVED"):
            st_code, _ = call(
                "POST",
                f"/volunteers/{backup}/action",
                {"caseId": animal_case_id, "action": st},
                token=self.coord_token,
            )
            self.assertEqual(st_code, 200)

        # 8. Escalate P0 case to 112
        status_112, esc = call("POST", f"/cases/{case_id}/escalate-112", {}, token=self.coord_token)
        self.assertEqual(status_112, 200)
        self.assertEqual(esc["telHref"], "tel:112")
        self.assertTrue(esc["case"]["escalated112"])


if __name__ == "__main__":
    unittest.main()
