import math
from typing import Any


WEIGHTS = {
    "life": 0.30,
    "vuln": 0.20,
    "exposure": 0.15,
    "weather": 0.15,
    "cred": 0.08,
    "crowd": 0.07,
    "age": 0.05,
}

LIFE_SCORES = {
    "unconscious": 1.0,
    "hypothermic": 1.0,
    "unconscious/hypothermic": 1.0,
    "immobile": 0.8,
    "injured": 0.7,
    "shivering": 0.5,
    "exposed": 0.5,
    "shivering/exposed": 0.5,
    "enquiry": 0.2,
}

VULN_SCORES = {
    "elderly": 1.0,
    "child": 1.0,
    "disabled": 1.0,
    "elderly/child/disabled": 1.0,
    "injured_animal": 0.8,
    "newborn_animal": 0.8,
    "adult": 0.5,
    "healthy_animal": 0.4,
}

WEATHER_SCORES = {
    "SEVERE": 1.0,
    "RED": 1.0,
    "ORANGE": 0.75,
    "YELLOW": 0.45,
    "NONE": 0.1,
}


def infer_life_condition(category: str, text: str, explicit: str | None = None) -> tuple[float, str]:
    if explicit and explicit.lower() in LIFE_SCORES:
        key = explicit.lower()
        return LIFE_SCORES[key], key
    low = (text or "").lower()
    if any(k in low for k in ("unconscious", "hypotherm", "not responding", "unresponsive", "behosh", "fainted")):
        return 1.0, "unconscious/hypothermic"
    if any(k in low for k in ("immobile", "unable to move", "unable to walk", "cannot stand", "paralyz")):
        return 0.8, "immobile"
    if category == "ANIMAL_INJURED" or any(k in low for k in ("injured", "bleeding", "fracture", "hit by", "wound", "chot")):
        return 0.7, "injured"
    if any(k in low for k in ("enquiry", "inquiry", "info", "check if")):
        return 0.2, "enquiry"
    return 0.5, "shivering/exposed"


def infer_vuln_group(category: str, text: str, explicit: str | None = None) -> tuple[float, str]:
    if explicit and explicit.lower() in VULN_SCORES:
        key = explicit.lower()
        return VULN_SCORES[key], key
    low = (text or "").lower()
    if category in ("ANIMAL_INJURED", "ANIMAL_COLD"):
        if category == "ANIMAL_INJURED" or any(
            k in low for k in ("injured", "bleed", "puppy", "kitten", "calf", "newborn", "baby", "wound")
        ):
            return 0.8, "injured/newborn animal"
        return 0.4, "healthy animal"
    if any(k in low for k in ("elderly", "old man", "old woman", "senior", "aged", "child", "kid", "baby", "infant", "disabled", "wheelchair")):
        return 1.0, "elderly/child/disabled"
    return 0.5, "adult"


def priority_band(score: float) -> str:
    if score >= 75:
        return "P0"
    if score >= 55:
        return "P1"
    if score >= 35:
        return "P2"
    return "P3"


def compute_priority_score(
    *,
    category: str,
    translated_text: str,
    life_condition: str | None = None,
    vuln_group: str | None = None,
    exposure_hours: float = 1.0,
    weather_level: str = "NONE",
    has_photo: bool = False,
    has_phone: bool = False,
    reporter_flagged: bool = False,
    n_reporters: int = 1,
    minutes_waiting: float = 0.0,
    sla_minutes: float = 30.0,
) -> dict[str, Any]:
    """Compute explainable 0-100 priority score, band (P0-P3), and per-term breakdown."""
    life_val, life_label = infer_life_condition(category, translated_text, life_condition)
    vuln_val, vuln_label = infer_vuln_group(category, translated_text, vuln_group)

    hrs = max(0.0, float(exposure_hours))
    exposure_val = 1.0 - math.exp(-hrs / 6.0)

    w_key = (weather_level or "NONE").upper()
    weather_val = WEATHER_SCORES.get(w_key, 0.1)

    cred_val = (
        (0.35 if has_photo else 0.0)
        + (0.35 if has_phone else 0.0)
        + (0.30 if not reporter_flagged else 0.0)
    )
    crowd_val = min(1.0, max(0, int(n_reporters) - 1) / 4.0)
    safe_sla = max(1.0, float(sla_minutes))
    age_val = min(1.0, max(0.0, float(minutes_waiting)) / safe_sla)

    raw_terms = {
        "life": (life_val, life_label),
        "vuln": (vuln_val, vuln_label),
        "exposure": (exposure_val, f"{hrs:.1f}h exposure"),
        "weather": (weather_val, f"Alert: {w_key}"),
        "cred": (cred_val, f"photo={has_photo}, phone={has_phone}, clean={not reporter_flagged}"),
        "crowd": (crowd_val, f"{n_reporters} reporter(s)"),
        "age": (age_val, f"{minutes_waiting:.0f}m / {safe_sla:.0f}m SLA"),
    }

    weighted_sum = sum(WEIGHTS[k] * raw_terms[k][0] for k in WEIGHTS)
    clipped = min(1.0, max(0.0, weighted_sum))
    score = round(100.0 * clipped, 1)
    band = priority_band(score)

    breakdown = []
    for key, weight in WEIGHTS.items():
        raw_v, reason = raw_terms[key]
        breakdown.append(
            {
                "term": key,
                "weight": weight,
                "raw": round(raw_v, 3),
                "points": round(100.0 * weight * raw_v, 1),
                "reason": reason,
            }
        )

    return {
        "priorityScore": score,
        "priorityBand": band,
        "breakdown": breakdown,
    }
