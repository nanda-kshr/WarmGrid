import re
from datetime import datetime
from typing import Any
from src.domain.geo import haversine_meters
from src.domain.image_service import dhash_similarity, label_similarity

STOPWORDS = {
    "a", "an", "the", "is", "are", "was", "in", "on", "at", "near", "by", "of",
    "to", "for", "and", "or", "with", "from", "outside", "since", "has", "have",
    "needs", "need", "help", "lying", "sitting", "very", "cold",
}

SUBJECT_BY_CATEGORY = {
    "PERSON_COLD": "PERSON",
    "ANIMAL_INJURED": "ANIMAL",
    "ANIMAL_COLD": "ANIMAL",
}


def subject_type(category: str) -> str:
    return SUBJECT_BY_CATEGORY.get(category, "PERSON")


def tokenize(text: str) -> set[str]:
    words = re.findall(r"[a-z0-9]+", (text or "").lower())
    return {w for w in words if len(w) > 2 and w not in STOPWORDS}


def token_similarity(text_a: str, text_b: str) -> float:
    ta = tokenize(text_a)
    tb = tokenize(text_b)
    if not ta or not tb:
        return 0.0
    inter = len(ta & tb)
    union = len(ta | tb)
    return round(inter / union, 3) if union else 0.0


def _parse_iso(ts: str) -> datetime:
    clean = ts.replace("Z", "+00:00")
    return datetime.fromisoformat(clean)


def find_duplicate_candidates(
    candidate: dict[str, Any],
    existing_items: list[dict[str, Any]],
    max_distance_m: float = 300.0,
    max_hours: float = 3.0,
    min_similarity: float = 0.15,
    min_image_similarity: float = 0.78,
) -> list[dict[str, Any]]:
    """Find open reports/cases within 300m, 3h, same subject type, via text or visual hash/labels."""
    cand_id = candidate.get("id")
    cand_subj = subject_type(candidate.get("category", ""))
    cand_lat = float(candidate["lat"])
    cand_lon = float(candidate["lon"])
    cand_time = _parse_iso(candidate["createdAt"])
    cand_text = candidate.get("translatedText") or candidate.get("originalText") or ""
    cand_hash = candidate.get("imageHash")
    cand_labels = candidate.get("imageLabels") or []

    matches: list[dict[str, Any]] = []
    for item in existing_items:
        if item.get("id") == cand_id:
            continue
        if item.get("mergedInto"):
            continue
        if item.get("status") in ("CLOSED", "REJECTED", "RESOLVED"):
            continue
        if subject_type(item.get("category", "")) != cand_subj:
            continue

        dist = haversine_meters(cand_lat, cand_lon, float(item["lat"]), float(item["lon"]))
        if dist > max_distance_m:
            continue

        hours_diff = abs((cand_time - _parse_iso(item["createdAt"])).total_seconds()) / 3600.0
        if hours_diff > max_hours:
            continue

        item_text = item.get("translatedText") or item.get("originalText") or ""
        sim = token_similarity(cand_text, item_text)
        img_sim = dhash_similarity(cand_hash, item.get("imageHash"))
        lbl_sim = label_similarity(cand_labels, item.get("imageLabels"))

        is_text_match = sim >= min_similarity
        is_visual_match = img_sim >= min_image_similarity
        is_label_match = lbl_sim >= 0.50 and bool(cand_labels) and bool(item.get("imageLabels"))

        if not (is_text_match or is_visual_match or is_label_match):
            continue

        match_type = "visual-dhash" if is_visual_match else ("rekognition-labels" if is_label_match and not is_text_match else "text")

        matches.append(
            {
                "id": item["id"],
                "entityType": item.get("entityType", "REPORT"),
                "trackingCode": item.get("trackingCode"),
                "status": item.get("status"),
                "distanceM": round(dist, 1),
                "hoursApart": round(hours_diff, 2),
                "similarity": sim,
                "imageSimilarity": img_sim if img_sim > 0 else None,
                "labelSimilarity": lbl_sim if lbl_sim > 0 else None,
                "matchType": match_type,
                "summary": item_text[:120],
            }
        )

    matches.sort(
        key=lambda m: (
            -(m.get("imageSimilarity") or 0.0),
            m["distanceM"],
            -m["similarity"],
        )
    )
    return matches
