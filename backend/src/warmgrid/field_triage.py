"""Hinglish/Hindi unstructured field message parser for safe 1-click Coordinator triage.

NOTE: Amazon Bedrock / Comprehend / Translate are explicitly blocked on this sandbox account's
Organization SCP (p-n4l69bq0 / ValidationException), so triage runs deterministically in Lambda
and always requires explicit human confirmation before mutating DynamoDB state.
"""

import re
from typing import Any

from .config import ValidationError

SITE_ALIASES = {
    "SH-SARAI": ("sarai", "pipal", "thala", "सराय"),
    "SH-BAWANA": ("bawana", "बवाना", "industrial"),
    "SH-OKHLA": ("okhla", "ओखला", "phase 2", "phase-2"),
    "SH-NDLS": ("ndls", "new delhi", "railway", "station", "नई दिल्ली"),
    "SH-ANANDVIHAR": ("anand vihar", "anandvihar", "आनंद विहार", "terminal"),
    "SH-AIIMS": ("aiims", "safdarjung", "subway", "एम्स"),
    "SH-KASHMERE": ("kashmere", "pushta", "कश्मीरी गेट", "yamuna"),
    "SH-NARELA": ("narela", "mandi", "नरेला"),
}

RAIN_KEYWORDS = ("barish", "baarish", "rain", "wet", "bheeg", "geela", "geelay", "भीग", "गील", "बारिश")
SURGE_KEYWORDS = ("aur", "aa gaye", "aaye", "chahiye", "need", "short", "extra", "अतिरिक्त", "चाहिए")
REDUCTION_KEYWORDS = (
    "mil gaye",
    "de diye",
    "kisi aur",
    "sirf",
    "kam",
    "drop",
    "fulfilled",
    "मिल गए",
    "कम",
)


def parse_field_note(message: str, shelters: list[dict]) -> dict[str, Any]:
    """Parse a Hinglish/Hindi/English radio/WhatsApp note into a structured proposal."""
    text = (message or "").strip()
    if len(text) < 4:
        raise ValidationError("Field message is too short to parse")

    lower = text.lower()

    # 1. Resolve site by alias or direct name match
    matched_site = None
    for s in shelters:
        sid = s["shelter_id"]
        aliases = SITE_ALIASES.get(sid, ())
        if s["name"].lower() in lower or sid.lower() in lower or any(a in lower for a in aliases):
            matched_site = s
            break

    if not matched_site:
        raise ValidationError(
            "Could not identify which site the message refers to. Mention e.g. Okhla, Sarai, Bawana, NDLS, or AIIMS."
        )

    # 2. Extract numeric quantities mentioned
    numbers = [int(n) for n in re.findall(r"\b(\d{1,3})\b", lower)]
    qty_hint = numbers[-1] if numbers else 15

    wet_bedding = any(k in lower for k in RAIN_KEYWORDS)
    is_reduction = any(k in lower for k in REDUCTION_KEYWORDS)
    is_surge = any(k in lower for k in SURGE_KEYWORDS)

    current_total = int(matched_site.get("demand_total", 0))
    if is_reduction and not wet_bedding:
        # e.g. "Okhla mein 20 mil gaye, ab sirf 10 chahiye" -> target is last number (10)
        proposed_total = qty_hint if ("sirf" in lower or "only" in lower or "ab " in lower) else max(0, current_total - qty_hint)
        intent = "DEMAND_DROP_REROUTE_CHECK"
    elif wet_bedding or is_surge:
        delta = sum(numbers) if (len(numbers) == 2 and wet_bedding and is_surge) else qty_hint
        proposed_total = current_total + delta
        intent = "SURGE_OR_WET_BEDDING"
    else:
        proposed_total = qty_hint
        intent = "DEMAND_UPDATE"

    proposed_urgency = "CRITICAL" if (wet_bedding or proposed_total > current_total) else matched_site.get("urgency", "HIGH")

    return {
        "parser_mode": "Deterministic Hinglish/Hindi NLP (Bedrock blocked by sandbox SCP)",
        "raw_message": text,
        "intent": intent,
        "shelter_id": matched_site["shelter_id"],
        "shelter_name": matched_site["name"],
        "current_demand_total": current_total,
        "proposed_demand_total": proposed_total,
        "proposed_urgency": proposed_urgency,
        "proposed_cold_exposure": bool(matched_site.get("cold_exposure")) or wet_bedding,
        "wet_bedding_detected": wet_bedding,
        "extracted_numbers": numbers,
    }
