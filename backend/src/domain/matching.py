from typing import Any
from src.domain.geo import estimate_eta_minutes, haversine_meters


REQUIRED_SKILLS = {
    "PERSON_COLD": {"FIRST_AID"},
    "ANIMAL_INJURED": {"ANIMAL_HANDLER", "VET"},
    "ANIMAL_COLD": {"ANIMAL_HANDLER", "VET"},
}


def compute_skill_fit(category: str, skills: list[str]) -> tuple[float, bool, str]:
    skill_set = {s.upper() for s in (skills or [])}
    needed = REQUIRED_SKILLS.get(category, {"FIRST_AID"})
    if not (skill_set & needed):
        missing = " or ".join(sorted(needed))
        return 0.0, False, f"missing {missing}"

    if category == "ANIMAL_INJURED":
        if "VET" in skill_set:
            return 1.0, True, "VET specialist for injured animal"
        return 0.85, True, "ANIMAL_HANDLER certified"
    if category == "ANIMAL_COLD":
        if "VET" in skill_set and "ANIMAL_HANDLER" in skill_set:
            return 1.0, True, "VET + ANIMAL_HANDLER"
        return 0.9, True, "Animal rescue skill matched"
    # PERSON_COLD
    if "FIRST_AID" in skill_set and ("PARAMEDIC" in skill_set or "SHELTER_GUIDE" in skill_set):
        return 1.0, True, "FIRST_AID + advanced cold-rescue"
    return 0.88, True, "FIRST_AID certified"


def rank_volunteers(
    case: dict[str, Any],
    volunteers: list[dict[str, Any]],
    excluded_volunteer_ids: set[str] | None = None,
) -> dict[str, list[dict[str, Any]]]:
    """Rank eligible volunteers by lowest dispatch cost and explain rejected candidates."""
    excluded = excluded_volunteer_ids or set()
    category = case["category"]
    c_lat = float(case["lat"])
    c_lon = float(case["lon"])

    eligible: list[dict[str, Any]] = []
    rejected: list[dict[str, Any]] = []

    for v in volunteers:
        vid = v["id"]
        dist_m = haversine_meters(c_lat, c_lon, float(v["lat"]), float(v["lon"]))
        eta_min = estimate_eta_minutes(c_lat, c_lon, float(v["lat"]), float(v["lon"]))
        skills = v.get("skills", [])
        skill_fit, has_skill, skill_note = compute_skill_fit(category, skills)

        rejection_reasons: list[str] = []
        if vid in excluded:
            rejection_reasons.append("previously declined or timed out on this case")
        if not v.get("verified", False):
            rejection_reasons.append("volunteer not verified")
        if v.get("status") != "AVAILABLE":
            rejection_reasons.append(f"unavailable (status: {v.get('status', 'UNKNOWN')})")
        if not has_skill:
            rejection_reasons.append(skill_note)

        if rejection_reasons:
            rejected.append(
                {
                    "volunteerId": vid,
                    "name": v["name"],
                    "skills": skills,
                    "distanceKm": round(dist_m / 1000.0, 2),
                    "etaMinutes": eta_min,
                    "status": v.get("status"),
                    "rejectedReasons": rejection_reasons,
                    "primaryReason": "; ".join(rejection_reasons),
                }
            )
            continue

        eta_norm = min(1.0, eta_min / 60.0)
        max_load = max(1, int(v.get("maxLoad", 2)))
        load_norm = min(1.0, float(v.get("activeLoad", 0)) / max_load)
        reliability = min(1.0, max(0.0, float(v.get("reliability", 0.85))))
        fatigue = min(1.0, max(0.0, float(v.get("fatigue", 0.1))))

        cost = (
            0.35 * eta_norm
            + 0.25 * (1.0 - skill_fit)
            + 0.15 * load_norm
            + 0.15 * (1.0 - reliability)
            + 0.10 * fatigue
        )

        eligible.append(
            {
                "volunteerId": vid,
                "name": v["name"],
                "phone": v.get("phone"),
                "skills": skills,
                "distanceKm": round(dist_m / 1000.0, 2),
                "etaMinutes": eta_min,
                "skillFit": round(skill_fit, 2),
                "skillNote": skill_note,
                "load": round(load_norm, 2),
                "reliability": round(reliability, 2),
                "fatigue": round(fatigue, 2),
                "cost": round(cost, 4),
                "explanation": {
                    "etaTerm": round(0.35 * eta_norm, 3),
                    "skillTerm": round(0.25 * (1.0 - skill_fit), 3),
                    "loadTerm": round(0.15 * load_norm, 3),
                    "reliabilityTerm": round(0.15 * (1.0 - reliability), 3),
                    "fatigueTerm": round(0.10 * fatigue, 3),
                },
            }
        )

    eligible.sort(key=lambda item: (item["cost"], item["etaMinutes"]))
    rejected.sort(key=lambda item: item["etaMinutes"])
    return {"eligible": eligible, "rejected": rejected}
