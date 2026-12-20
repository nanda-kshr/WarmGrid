from datetime import datetime, timedelta, timezone
import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from src.domain.dedup import find_duplicate_candidates, token_similarity
from src.domain.image_service import check_category_match, dhash_hamming_distance, dhash_similarity, label_similarity
from src.domain.matching import rank_volunteers
from src.domain.scoring import compute_priority_score, priority_band
from src.domain.state_machine import InvalidTransitionError, build_event, validate_transition
from src.domain.translate_service import fallback_translate_hi_to_en


class DomainTests(unittest.TestCase):
    def test_scoring_p0_elderly_hypothermia(self) -> None:
        res = compute_priority_score(
            category="PERSON_COLD",
            translated_text="An elderly person is lying unconscious in the cold near India Gate",
            exposure_hours=6.0,
            weather_level="SEVERE",
            has_photo=True,
            has_phone=True,
            reporter_flagged=False,
            n_reporters=3,
            minutes_waiting=20.0,
            sla_minutes=30.0,
        )
        self.assertGreaterEqual(res["priorityScore"], 75.0)
        self.assertEqual(res["priorityBand"], "P0")
        self.assertEqual(len(res["breakdown"]), 7)
        terms = {b["term"]: b for b in res["breakdown"]}
        self.assertEqual(terms["life"]["raw"], 1.0)
        self.assertEqual(terms["vuln"]["raw"], 1.0)
        self.assertEqual(terms["weather"]["raw"], 1.0)

    def test_priority_bands_thresholds(self) -> None:
        self.assertEqual(priority_band(75), "P0")
        self.assertEqual(priority_band(74.9), "P1")
        self.assertEqual(priority_band(55), "P1")
        self.assertEqual(priority_band(35), "P2")
        self.assertEqual(priority_band(34.9), "P3")

    def test_dedup_within_300m_and_3h(self) -> None:
        now = datetime.now(timezone.utc)
        existing = [
            {
                "id": "REP-1",
                "entityType": "REPORT",
                "trackingCode": "WR-1001",
                "status": "RECEIVED",
                "category": "PERSON_COLD",
                "lat": 28.6129,
                "lon": 77.2295,
                "createdAt": (now - timedelta(minutes=30)).isoformat(),
                "translatedText": "Elderly person shivering near India Gate footpath without blanket",
            },
            {
                "id": "REP-FAR",
                "entityType": "REPORT",
                "trackingCode": "WR-1002",
                "status": "RECEIVED",
                "category": "PERSON_COLD",
                "lat": 28.7041,
                "lon": 77.1025,
                "createdAt": (now - timedelta(minutes=10)).isoformat(),
                "translatedText": "Elderly person shivering near India Gate footpath",
            },
            {
                "id": "REP-ANIMAL",
                "entityType": "REPORT",
                "trackingCode": "WR-1003",
                "status": "RECEIVED",
                "category": "ANIMAL_INJURED",
                "lat": 28.6130,
                "lon": 77.2296,
                "createdAt": (now - timedelta(minutes=10)).isoformat(),
                "translatedText": "Injured dog near India Gate footpath",
            },
        ]
        candidate = {
            "id": "REP-NEW",
            "category": "PERSON_COLD",
            "lat": 28.6134,  # ~55m away
            "lon": 77.2298,
            "createdAt": now.isoformat(),
            "translatedText": "Old person unconscious near India Gate footpath needs blanket",
        }
        matches = find_duplicate_candidates(candidate, existing)
        self.assertEqual(len(matches), 1)
        self.assertEqual(matches[0]["id"], "REP-1")
        self.assertLessEqual(matches[0]["distanceM"], 300.0)
        self.assertGreater(token_similarity("India Gate footpath", "India Gate"), 0.5)

    def test_state_machine_validation_and_event(self) -> None:
        validate_transition("RECEIVED", "VERIFIED")
        validate_transition("VERIFIED", "OFFERED")
        validate_transition("OFFERED", "ASSIGNED")
        with self.assertRaises(InvalidTransitionError):
            validate_transition("RECEIVED", "ASSIGNED")
        with self.assertRaises(InvalidTransitionError):
            validate_transition("RECEIVED", "REJECTED", reason="")
        validate_transition("RECEIVED", "REJECTED", reason="Duplicate spam")
        evt = build_event(
            case_id="CASE-1",
            actor="coordinator",
            from_state="RECEIVED",
            to_state="VERIFIED",
            reason="Confirmed via phone",
        )
        self.assertEqual(evt["from"], "RECEIVED")
        self.assertEqual(evt["to"], "VERIFIED")
        self.assertTrue(evt["eventId"].startswith("EVT-"))

    def test_matching_filters_and_explains_rejection(self) -> None:
        case = {"id": "CASE-ANIMAL", "category": "ANIMAL_INJURED", "lat": 28.6315, "lon": 77.2167}
        volunteers = [
            {
                "id": "VOL-1",
                "name": "Ravi (Nearest, First Aid only)",
                "lat": 28.6316,
                "lon": 77.2168,
                "verified": True,
                "status": "AVAILABLE",
                "skills": ["FIRST_AID"],
                "activeLoad": 0,
                "maxLoad": 2,
                "reliability": 0.95,
                "fatigue": 0.1,
            },
            {
                "id": "VOL-2",
                "name": "Meera (Vet)",
                "lat": 28.6400,
                "lon": 77.2200,
                "verified": True,
                "status": "AVAILABLE",
                "skills": ["VET", "ANIMAL_HANDLER"],
                "activeLoad": 0,
                "maxLoad": 2,
                "reliability": 0.92,
                "fatigue": 0.15,
            },
            {
                "id": "VOL-3",
                "name": "Amit (Busy)",
                "lat": 28.6320,
                "lon": 77.2170,
                "verified": True,
                "status": "BUSY",
                "skills": ["ANIMAL_HANDLER"],
                "activeLoad": 2,
                "maxLoad": 2,
                "reliability": 0.9,
                "fatigue": 0.5,
            },
        ]
        ranked = rank_volunteers(case, volunteers)
        self.assertEqual(len(ranked["eligible"]), 1)
        self.assertEqual(ranked["eligible"][0]["volunteerId"], "VOL-2")
        rejected_by_id = {r["volunteerId"]: r for r in ranked["rejected"]}
        self.assertIn("VOL-1", rejected_by_id)
        self.assertIn("ANIMAL_HANDLER", rejected_by_id["VOL-1"]["primaryReason"])
        self.assertIn("VOL-3", rejected_by_id)

    def test_hindi_fallback_translation(self) -> None:
        hi = "इंडिया गेट के पास एक बुजुर्ग व्यक्ति ठंड में बेहोश पड़ा है"
        en = fallback_translate_hi_to_en(hi)
        self.assertIn("India Gate", en)
        self.assertIn("elderly person", en)
        self.assertIn("unconscious", en)

    def test_image_dhash_and_label_dedup(self) -> None:
        h1 = "0123456789abcdef"
        h2 = "0123456789abcdee"  # 1 bit flipped -> 98.4% similar
        self.assertEqual(dhash_hamming_distance(h1, h2), 1)
        self.assertGreater(dhash_similarity(h1, h2), 0.95)
        self.assertGreaterEqual(label_similarity(["Dog", "Animal", "Street"], ["Dog", "Animal", "Road"]), 0.5)

        chk_ok = check_category_match("ANIMAL_INJURED", ["Dog", "Animal"])
        self.assertTrue(chk_ok["matched"])
        chk_bad = check_category_match("PERSON_COLD", ["Dog", "Pet"])
        self.assertFalse(chk_bad["matched"])

        now = datetime.now(timezone.utc)
        existing = [
            {
                "id": "REP-IMG-1",
                "entityType": "REPORT",
                "trackingCode": "WR-9001",
                "status": "RECEIVED",
                "category": "ANIMAL_INJURED",
                "lat": 28.6315,
                "lon": 77.2167,
                "createdAt": (now - timedelta(minutes=15)).isoformat(),
                "translatedText": "Brown stray near metro gate",
                "imageHash": h1,
                "imageLabels": ["Dog", "Animal"],
            }
        ]
        # Completely different text, yet matched by visual dHash!
        cand = {
            "id": "REP-IMG-2",
            "category": "ANIMAL_INJURED",
            "lat": 28.6317,
            "lon": 77.2168,
            "createdAt": now.isoformat(),
            "translatedText": "Possible puppy spotted outside shop",
            "imageHash": h2,
            "imageLabels": ["Puppy"],
        }
        matches = find_duplicate_candidates(cand, existing)
        self.assertEqual(len(matches), 1)
        self.assertEqual(matches[0]["matchType"], "visual-dhash")
        self.assertGreater(matches[0]["imageSimilarity"], 0.95)


if __name__ == "__main__":
    unittest.main()
