from datetime import datetime, timedelta, timezone
import os
import uuid
from typing import Any

from src.db import get_store
from src.domain.auth import (
    build_demo_users,
    check_rate_limit,
    create_jwt,
    public_user_dict,
    verify_password,
)
from src.domain.dedup import find_duplicate_candidates
from src.domain.geo import coarsen_coords
from src.domain.image_service import check_category_match, detect_image_labels
from src.domain.matching import rank_volunteers
from src.domain.scoring import compute_priority_score
from src.domain.seed_data import build_seed_dataset
from src.domain.state_machine import InvalidTransitionError, build_event, validate_transition
from src.domain.translate_service import translate_description
from src.domain.weather import BUNDLED_CAP_ALERT, fetch_sachet_cold_alerts

try:
    import boto3
except ImportError:
    boto3 = None


DEFAULT_SLA_SECONDS = int(os.environ.get("SLA_TIMEOUT_SECONDS", "120"))
BED_RESERVE_MINUTES = 45
DEMO_REPORT_COOLDOWN_MINUTES = 180


def _now_dt() -> datetime:
    return datetime.now(timezone.utc)


def _now_iso() -> str:
    return _now_dt().isoformat()


def _parse_iso(ts: str | None) -> datetime:
    if not ts:
        return _now_dt()
    return datetime.fromisoformat(ts.replace("Z", "+00:00"))


def _gsi_sort_key(priority_score: float, created_at: str) -> str:
    inv = max(0.0, 999.9 - float(priority_score))
    return f"{inv:06.1f}#{created_at}"


def _get_weather_state(store) -> dict[str, Any]:
    w = store.get_item("WEATHER#ACTIVE", "META")
    if not w:
        w = {
            "PK": "WEATHER#ACTIVE",
            "SK": "META",
            "alertMode": "SEVERE",
            "manualOverride": False,
            "source": "CACHED_FALLBACK",
            "lastSuccessfulPoll": _now_iso(),
            "lastPollStatus": "Cached Delhi NCR CAP fallback active",
            "expiresAt": (_now_dt() + timedelta(hours=6)).isoformat(),
            "alerts": [BUNDLED_CAP_ALERT],
        }
        store.put_item(w)
    return w


def _weather_level(weather: dict[str, Any]) -> str:
    if weather.get("manualOverride"):
        return str(weather.get("alertMode", "SEVERE")).upper()
    exp = _parse_iso(weather.get("expiresAt"))
    if exp < _now_dt():
        return "NONE"
    return str(weather.get("alertMode", "NONE")).upper()


def _minutes_waiting(created_at: str) -> float:
    delta = (_now_dt() - _parse_iso(created_at)).total_seconds() / 60.0
    return max(0.0, delta)


def _rescore_record(rec: dict[str, Any], weather_level: str) -> dict[str, Any]:
    scored = compute_priority_score(
        category=rec["category"],
        translated_text=rec.get("translatedText") or rec.get("originalText") or "",
        life_condition=rec.get("lifeCondition"),
        vuln_group=rec.get("vulnGroup"),
        exposure_hours=float(rec.get("exposureHours", 1.0)),
        weather_level=weather_level,
        has_photo=bool(rec.get("hasPhoto") or rec.get("photoKey")),
        has_phone=bool((rec.get("phone") or "").strip()),
        reporter_flagged=bool(rec.get("reporterFlagged", False)),
        n_reporters=int(rec.get("nReporters", 1)),
        minutes_waiting=_minutes_waiting(rec["createdAt"]),
    )
    rec["priorityScore"] = scored["priorityScore"]
    rec["priorityBand"] = scored["priorityBand"]
    rec["breakdown"] = scored["breakdown"]
    rec["updatedAt"] = _now_iso()
    if rec.get("entityType") == "REPORT" and rec.get("status") == "RECEIVED":
        rec["GSI1PK"] = "STATUS#RECEIVED"
        rec["GSI1SK"] = _gsi_sort_key(rec["priorityScore"], rec["createdAt"])
    elif rec.get("entityType") == "CASE" and rec.get("status") not in ("CLOSED", "REJECTED"):
        rec["GSI1PK"] = "CASE#OPEN"
        rec["GSI1SK"] = _gsi_sort_key(rec["priorityScore"], rec["createdAt"])
    return rec


def _attach_photo_url(rec: dict[str, Any]) -> dict[str, Any]:
    out = dict(rec)
    photo_key = out.get("photoKey")
    bucket = os.environ.get("PHOTO_BUCKET")
    if photo_key and bucket and boto3 is not None:
        try:
            s3 = boto3.client("s3")
            out["photoUrl"] = s3.generate_presigned_url(
                "get_object",
                Params={"Bucket": bucket, "Key": photo_key},
                ExpiresIn=900,
            )
        except Exception:
            out["photoUrl"] = None
    return out


def create_presigned_upload(filename: str, content_type: str) -> dict[str, Any]:
    bucket = os.environ.get("PHOTO_BUCKET")
    ext = (filename or "photo.jpg").split(".")[-1][:8] or "jpg"
    key = f"reports/{_now_dt().strftime('%Y%m%d')}/{uuid.uuid4().hex[:12]}.{ext}"
    if not bucket or boto3 is None:
        return {"photoKey": key, "uploadUrl": None, "mode": "local-placeholder"}
    s3 = boto3.client("s3")
    url = s3.generate_presigned_url(
        "put_object",
        Params={"Bucket": bucket, "Key": key, "ContentType": content_type or "image/jpeg"},
        ExpiresIn=300,
    )
    return {"photoKey": key, "uploadUrl": url, "mode": "s3-presigned"}


def create_report(payload: dict[str, Any], idempotency_key: str | None = None) -> dict[str, Any]:
    store = get_store()
    if idempotency_key:
        existing_idem = store.get_item(f"IDEM#{idempotency_key}", "META")
        if existing_idem and existing_idem.get("reportId"):
            rep = store.get_item(f"REPORT#{existing_idem['reportId']}", "META")
            if rep:
                return {"report": _attach_photo_url(rep), "idempotentReplay": True}

    category = payload.get("category") or "PERSON_COLD"
    if category not in ("PERSON_COLD", "ANIMAL_INJURED", "ANIMAL_COLD"):
        raise ValueError("Invalid category; expected PERSON_COLD, ANIMAL_INJURED, or ANIMAL_COLD")
    description = (payload.get("description") or "").strip()
    if len(description) < 4:
        raise ValueError("Description must be at least 4 characters")
    lat = float(payload.get("lat", 28.6139))
    lon = float(payload.get("lon", 77.2090))
    phone = (payload.get("phone") or "").strip()
    photo_key = payload.get("photoKey")
    has_photo = bool(payload.get("hasPhoto") or photo_key)
    image_hash = (payload.get("imageHash") or "").strip().lower() or None
    exposure_hours = float(payload.get("exposureHours", 1.5))
    language_hint = payload.get("language", "auto")

    label_info = {"labels": [], "source": "no-photo"}
    if photo_key:
        label_info = detect_image_labels(os.environ.get("PHOTO_BUCKET"), photo_key)
    cat_check = check_category_match(category, label_info["labels"])

    trans = translate_description(description, language_hint=language_hint)
    weather = _get_weather_state(store)
    w_level = _weather_level(weather)

    report_id = f"REP-{uuid.uuid4().hex[:8].upper()}"
    tracking_code = f"WR-{uuid.uuid4().hex[:4].upper()}"
    now_iso = _now_iso()

    report: dict[str, Any] = {
        "PK": f"REPORT#{report_id}",
        "SK": "META",
        "id": report_id,
        "entityType": "REPORT",
        "trackingCode": tracking_code,
        "status": "RECEIVED",
        "category": category,
        "originalText": trans["originalText"],
        "translatedText": trans["translatedText"],
        "detectedLanguage": trans["detectedLanguage"],
        "translationSource": trans["translationSource"],
        "lat": lat,
        "lon": lon,
        "locationLabel": (payload.get("locationLabel") or f"{lat:.4f}, {lon:.4f}").strip(),
        "phone": phone,
        "hasPhoto": has_photo,
        "photoKey": photo_key,
        "imageHash": image_hash,
        "imageLabels": label_info["labels"],
        "imageAnalysisSource": label_info["source"],
        "categoryCheck": cat_check,
        "exposureHours": exposure_hours,
        "lifeCondition": payload.get("lifeCondition"),
        "vulnGroup": payload.get("vulnGroup"),
        "nReporters": 1,
        "mergedReportIds": [],
        "mergedInto": None,
        "possibleDuplicates": [],
        "infoRequests": [],
        "createdAt": now_iso,
        "updatedAt": now_iso,
        "version": 1,
        "simulated": bool(payload.get("simulated", False)),
    }

    _rescore_record(report, w_level)

    # Check duplicates against open reports and open cases
    open_reports = store.scan_prefix("REPORT#")
    open_cases = [c for c in store.scan_prefix("CASE#") if c.get("status") not in ("CLOSED", "REJECTED", "RESOLVED")]
    dups = find_duplicate_candidates(report, open_reports + open_cases)
    report["possibleDuplicates"] = dups

    # Link reverse suggestion on existing reports/cases for visibility
    for match in dups:
        prefix = "CASE#" if match["entityType"] == "CASE" else "REPORT#"
        target = store.get_item(f"{prefix}{match['id']}", "META")
        if target:
            target_dups = [d for d in target.get("possibleDuplicates", []) if d.get("id") != report_id]
            target_dups.append(
                {
                    "id": report_id,
                    "entityType": "REPORT",
                    "trackingCode": tracking_code,
                    "status": "RECEIVED",
                    "distanceM": match["distanceM"],
                    "hoursApart": match["hoursApart"],
                    "similarity": match["similarity"],
                    "imageSimilarity": match.get("imageSimilarity"),
                    "labelSimilarity": match.get("labelSimilarity"),
                    "matchType": match.get("matchType", "text"),
                    "summary": report["translatedText"][:120],
                }
            )
            target["possibleDuplicates"] = target_dups
            store.put_item(target)

    store.put_item(report)

    if idempotency_key:
        store.put_item(
            {
                "PK": f"IDEM#{idempotency_key}",
                "SK": "META",
                "reportId": report_id,
                "trackingCode": tracking_code,
                "createdAt": now_iso,
            }
        )

    return {"report": _attach_photo_url(report), "idempotentReplay": False}


def list_reports() -> list[dict[str, Any]]:
    store = get_store()
    items = store.scan_prefix("REPORT#")
    active_ids = {
        r["id"]
        for r in items
        if r.get("status") == "RECEIVED" and not r.get("mergedInto")
    }
    for r in items:
        if r.get("possibleDuplicates"):
            r["possibleDuplicates"] = [
                d for d in r["possibleDuplicates"] if d.get("id") in active_ids
            ]
    items.sort(key=lambda x: (-float(x.get("priorityScore", 0)), x.get("createdAt", "")))
    return [_attach_photo_url(i) for i in items]


def get_report(report_id: str) -> dict[str, Any] | None:
    store = get_store()
    rep = store.get_item(f"REPORT#{report_id}", "META")
    return _attach_photo_url(rep) if rep else None


def track_by_code(tracking_code: str) -> dict[str, Any] | None:
    store = get_store()
    code = tracking_code.strip().upper()
    for c in store.scan_prefix("CASE#"):
        if str(c.get("trackingCode", "")).upper() == code:
            return _sanitize_public_status(c)
    for r in store.scan_prefix("REPORT#"):
        if str(r.get("trackingCode", "")).upper() == code:
            return _sanitize_public_status(r)
    return None


def _sanitize_public_status(item: dict[str, Any]) -> dict[str, Any]:
    clat, clon = coarsen_coords(item["lat"], item["lon"])
    return {
        "trackingCode": item.get("trackingCode"),
        "entityType": item.get("entityType"),
        "status": item.get("status"),
        "category": item.get("category"),
        "priorityBand": item.get("priorityBand"),
        "priorityScore": item.get("priorityScore"),
        "translatedText": item.get("translatedText"),
        "originalText": item.get("originalText"),
        "approxLat": clat,
        "approxLon": clon,
        "createdAt": item.get("createdAt"),
        "updatedAt": item.get("updatedAt"),
        "mergedInto": item.get("mergedInto"),
    }


def merge_report(source_report_id: str, target_id: str, actor: str = "coordinator") -> dict[str, Any]:
    store = get_store()
    src = store.get_item(f"REPORT#{source_report_id}", "META")
    if not src:
        raise KeyError(f"Source report {source_report_id} not found")
    if src.get("mergedInto"):
        raise ValueError("Source report is already merged")

    target = store.get_item(f"CASE#{target_id}", "META") or store.get_item(f"REPORT#{target_id}", "META")
    if not target:
        raise KeyError(f"Target {target_id} not found")
    if target["id"] == src["id"]:
        raise ValueError("Cannot merge report into itself")

    weather = _get_weather_state(store)
    w_level = _weather_level(weather)

    # Mark source merged without ever deleting it
    src["status"] = "MERGED"
    src["mergedInto"] = target["id"]
    src["GSI1PK"] = "STATUS#MERGED"
    src["updatedAt"] = _now_iso()
    src["version"] = int(src.get("version", 1)) + 1
    store.put_item(src)

    # Update target reporter count and re-score
    merged_ids = list(target.get("mergedReportIds", []))
    if src["id"] not in merged_ids:
        merged_ids.append(src["id"])
    target["mergedReportIds"] = merged_ids
    target["nReporters"] = int(target.get("nReporters", 1)) + int(src.get("nReporters", 1))
    target["possibleDuplicates"] = [
        d for d in target.get("possibleDuplicates", []) if d.get("id") != src["id"]
    ]
    if src.get("hasPhoto"):
        target["hasPhoto"] = True
    _rescore_record(target, w_level)
    target["version"] = int(target.get("version", 1)) + 1
    store.put_item(target)

    if target.get("entityType") == "CASE":
        evt = build_event(
            case_id=target["id"],
            actor=actor,
            from_state=target["status"],
            to_state=target["status"],
            reason=f"Merged duplicate report {src['trackingCode']} ({src['id']}); n_reporters={target['nReporters']}",
        )
        store.put_item({"PK": f"CASE#{target['id']}", "SK": f"EVENT#{evt['when']}#{evt['eventId']}", **evt})

    return {"mergedSource": src, "updatedTarget": _attach_photo_url(target)}


def verify_report(report_id: str, actor: str = "coordinator", reason: str = "Verified by coordinator") -> dict[str, Any]:
    store = get_store()
    rep = store.get_item(f"REPORT#{report_id}", "META")
    if not rep:
        raise KeyError(f"Report {report_id} not found")
    if rep.get("status") == "VERIFIED" and rep.get("caseId"):
        existing_case = store.get_item(f"CASE#{rep['caseId']}", "META")
        if existing_case:
            return {"report": rep, "case": existing_case}
    validate_transition(rep.get("status", "RECEIVED"), "VERIFIED")

    case_id = f"CASE-{uuid.uuid4().hex[:8].upper()}"
    now_iso = _now_iso()

    rep["status"] = "VERIFIED"
    rep["caseId"] = case_id
    rep["GSI1PK"] = "STATUS#VERIFIED"
    rep["updatedAt"] = now_iso
    rep["version"] = int(rep.get("version", 1)) + 1
    store.put_item(rep)

    weather = _get_weather_state(store)
    w_level = _weather_level(weather)

    case_item: dict[str, Any] = {
        "PK": f"CASE#{case_id}",
        "SK": "META",
        "id": case_id,
        "entityType": "CASE",
        "reportId": rep["id"],
        "trackingCode": rep["trackingCode"],
        "status": "VERIFIED",
        "category": rep["category"],
        "originalText": rep["originalText"],
        "translatedText": rep["translatedText"],
        "detectedLanguage": rep["detectedLanguage"],
        "translationSource": rep["translationSource"],
        "lat": rep["lat"],
        "lon": rep["lon"],
        "locationLabel": rep.get("locationLabel", ""),
        "phone": rep.get("phone", ""),
        "hasPhoto": rep.get("hasPhoto", False),
        "photoKey": rep.get("photoKey"),
        "exposureHours": rep.get("exposureHours", 1.5),
        "lifeCondition": rep.get("lifeCondition"),
        "vulnGroup": rep.get("vulnGroup"),
        "nReporters": rep.get("nReporters", 1),
        "mergedReportIds": rep.get("mergedReportIds", []),
        "possibleDuplicates": rep.get("possibleDuplicates", []),
        "slaBreached": False,
        "escalated112": False,
        "excludedVolunteerIds": [],
        "currentAssignment": None,
        "reservedShelterId": None,
        "createdAt": rep["createdAt"],
        "verifiedAt": now_iso,
        "updatedAt": now_iso,
        "version": 1,
        "simulated": rep.get("simulated", False),
    }
    _rescore_record(case_item, w_level)
    store.put_item(case_item)

    evt = build_event(
        case_id=case_id,
        actor=actor,
        from_state="RECEIVED",
        to_state="VERIFIED",
        reason=reason,
        metadata={"reportId": rep["id"], "priorityScore": case_item["priorityScore"]},
    )
    store.put_item({"PK": f"CASE#{case_id}", "SK": f"EVENT#{evt['when']}#{evt['eventId']}", **evt})

    return {"report": rep, "case": _attach_photo_url(case_item)}


def reject_report(report_id: str, actor: str = "coordinator", reason: str = "") -> dict[str, Any]:
    store = get_store()
    rep = store.get_item(f"REPORT#{report_id}", "META")
    if not rep:
        raise KeyError(f"Report {report_id} not found")
    validate_transition(rep.get("status", "RECEIVED"), "REJECTED", reason=reason)
    rep["status"] = "REJECTED"
    rep["rejectReason"] = reason.strip()
    rep["GSI1PK"] = "STATUS#REJECTED"
    rep["updatedAt"] = _now_iso()
    rep["version"] = int(rep.get("version", 1)) + 1
    store.put_item(rep)
    return rep


def request_info_report(report_id: str, actor: str = "coordinator", note: str = "") -> dict[str, Any]:
    store = get_store()
    rep = store.get_item(f"REPORT#{report_id}", "META")
    if not rep:
        raise KeyError(f"Report {report_id} not found")
    if not (note or "").strip():
        raise ValueError("Info request note is required")
    reqs = list(rep.get("infoRequests", []))
    reqs.append({"who": actor, "when": _now_iso(), "note": note.strip()})
    rep["infoRequests"] = reqs
    rep["updatedAt"] = _now_iso()
    rep["version"] = int(rep.get("version", 1)) + 1
    store.put_item(rep)
    return rep


def list_cases(include_closed: bool = True) -> list[dict[str, Any]]:
    store = get_store()
    cases = store.scan_prefix("CASE#")
    if not include_closed:
        cases = [c for c in cases if c.get("status") not in ("CLOSED", "REJECTED")]
    cases.sort(key=lambda x: (-float(x.get("priorityScore", 0)), x.get("createdAt", "")))
    return [_attach_photo_url(c) for c in cases]


def get_case_detail(case_id: str) -> dict[str, Any] | None:
    store = get_store()
    case = store.get_item(f"CASE#{case_id}", "META")
    if not case:
        return None
    events = store.query_pk(f"CASE#{case_id}", sk_prefix="EVENT#")
    events.sort(key=lambda e: e.get("when", ""))
    return {"case": _attach_photo_url(case), "events": events}


def get_dispatch_candidates(case_id: str) -> dict[str, Any]:
    store = get_store()
    case = store.get_item(f"CASE#{case_id}", "META")
    if not case:
        raise KeyError(f"Case {case_id} not found")
    volunteers = store.scan_prefix("VOLUNTEER#")
    excluded = set(case.get("excludedVolunteerIds", []))
    ranked = rank_volunteers(case, volunteers, excluded_volunteer_ids=excluded)
    return {"caseId": case_id, "category": case["category"], **ranked}


def _create_offer_for_case(
    store,
    case: dict[str, Any],
    volunteer_id: str,
    backup_volunteer_id: str | None,
    actor: str,
    reason: str,
) -> dict[str, Any]:
    vol = store.get_item(f"VOLUNTEER#{volunteer_id}", "META")
    if not vol:
        raise KeyError(f"Volunteer {volunteer_id} not found")
    backup_vol = store.get_item(f"VOLUNTEER#{backup_volunteer_id}", "META") if backup_volunteer_id else None

    from_state = case["status"]
    validate_transition(from_state, "OFFERED")
    now = _now_dt()
    expires_at = (now + timedelta(seconds=DEFAULT_SLA_SECONDS)).isoformat()
    assignment_id = f"ASG-{uuid.uuid4().hex[:8].upper()}"

    case["status"] = "OFFERED"
    case["currentAssignment"] = {
        "assignmentId": assignment_id,
        "volunteerId": vol["id"],
        "volunteerName": vol["name"],
        "backupVolunteerId": backup_vol["id"] if backup_vol else None,
        "backupVolunteerName": backup_vol["name"] if backup_vol else None,
        "status": "OFFERED",
        "offeredAt": now.isoformat(),
        "expiresAt": expires_at,
        "acceptedAt": None,
    }
    case["GSI1PK"] = "CASE#OPEN"
    case["GSI1SK"] = _gsi_sort_key(case["priorityScore"], case["createdAt"])
    case["updatedAt"] = now.isoformat()
    case["version"] = int(case.get("version", 1)) + 1
    store.put_item(case)

    evt = build_event(
        case_id=case["id"],
        actor=actor,
        from_state=from_state,
        to_state="OFFERED",
        reason=reason,
        metadata={
            "volunteerId": vol["id"],
            "volunteerName": vol["name"],
            "backupVolunteerId": backup_vol["id"] if backup_vol else None,
            "expiresAt": expires_at,
        },
    )
    store.put_item({"PK": f"CASE#{case['id']}", "SK": f"EVENT#{evt['when']}#{evt['eventId']}", **evt})
    return case


def dispatch_case(
    case_id: str,
    *,
    volunteer_id: str,
    backup_volunteer_id: str | None = None,
    shelter_id: str | None = None,
    deduct_blankets: int = 0,
    deduct_food: int = 0,
    expected_version: int | None = None,
    actor: str = "coordinator",
) -> dict[str, Any]:
    store = get_store()
    case = store.get_item(f"CASE#{case_id}", "META")
    if not case:
        raise KeyError(f"Case {case_id} not found")
    if expected_version is not None and int(case.get("version", 1)) != int(expected_version):
        raise ValueError("Version conflict: refresh case before dispatching")

    # Optional shelter bed reservation + inventory deduction
    reservation = None
    if shelter_id:
        subj = "ANIMAL" if case["category"].startswith("ANIMAL") else "HUMAN"
        reservation = reserve_shelter_bed(shelter_id, case_id=case_id, subject_type=subj)
        case["reservedShelterId"] = shelter_id
        if deduct_blankets > 0 or deduct_food > 0:
            adjust_shelter_inventory(
                shelter_id,
                blanket_delta=-max(0, int(deduct_blankets)),
                food_delta=-max(0, int(deduct_food)),
            )

    updated_case = _create_offer_for_case(
        store,
        case,
        volunteer_id=volunteer_id,
        backup_volunteer_id=backup_volunteer_id,
        actor=actor,
        reason=f"Offered to {volunteer_id}" + (f" (backup: {backup_volunteer_id})" if backup_volunteer_id else ""),
    )
    return {"case": _attach_photo_url(updated_case), "reservation": reservation}


def volunteer_action(
    *,
    volunteer_id: str,
    case_id: str,
    action: str,
    lat: float | None = None,
    lon: float | None = None,
    reason: str = "",
) -> dict[str, Any]:
    store = get_store()
    vol = store.get_item(f"VOLUNTEER#{volunteer_id}", "META")
    if not vol:
        raise KeyError(f"Volunteer {volunteer_id} not found")

    if lat is not None and lon is not None:
        vol["lat"] = float(lat)
        vol["lon"] = float(lon)
    vol["lastSeenAt"] = _now_iso()

    if action == "LOCATION":
        store.put_item(vol)
        return {"volunteer": vol}

    case = store.get_item(f"CASE#{case_id}", "META")
    if not case:
        raise KeyError(f"Case {case_id} not found")
    asg = case.get("currentAssignment") or {}
    if asg.get("volunteerId") != volunteer_id:
        raise ValueError("This case is not currently assigned/offered to you")

    from_state = case["status"]
    now_iso = _now_iso()

    if action == "ACCEPT":
        validate_transition(from_state, "ASSIGNED")
        case["status"] = "ASSIGNED"
        asg["status"] = "ASSIGNED"
        asg["acceptedAt"] = now_iso
        case["currentAssignment"] = asg
        vol["activeLoad"] = int(vol.get("activeLoad", 0)) + 1
        if vol["activeLoad"] >= int(vol.get("maxLoad", 2)):
            vol["status"] = "BUSY"
        store.put_item(vol)
        evt = build_event(
            case_id=case_id,
            actor=volunteer_id,
            from_state=from_state,
            to_state="ASSIGNED",
            reason=reason or f"{vol['name']} accepted dispatch",
        )
        case["updatedAt"] = now_iso
        case["version"] = int(case.get("version", 1)) + 1
        store.put_item(case)
        store.put_item({"PK": f"CASE#{case_id}", "SK": f"EVENT#{evt['when']}#{evt['eventId']}", **evt})
        return {"case": _attach_photo_url(case), "volunteer": vol}

    if action == "DECLINE":
        excluded = list(case.get("excludedVolunteerIds", []))
        if volunteer_id not in excluded:
            excluded.append(volunteer_id)
        case["excludedVolunteerIds"] = excluded
        asg["status"] = "DECLINED"
        case["currentAssignment"] = asg
        backup_id = asg.get("backupVolunteerId")
        store.put_item(vol)
        if backup_id and backup_id not in excluded:
            _create_offer_for_case(
                store,
                case,
                volunteer_id=backup_id,
                backup_volunteer_id=None,
                actor=volunteer_id,
                reason=f"Declined by {vol['name']}; auto-offered to backup {backup_id}",
            )
            return {"case": _attach_photo_url(case), "reassignedTo": backup_id}
        validate_transition(from_state, "VERIFIED")
        case["status"] = "VERIFIED"
        case["updatedAt"] = now_iso
        case["version"] = int(case.get("version", 1)) + 1
        store.put_item(case)
        evt = build_event(
            case_id=case_id,
            actor=volunteer_id,
            from_state=from_state,
            to_state="VERIFIED",
            reason=reason or f"Declined by {vol['name']}",
        )
        store.put_item({"PK": f"CASE#{case_id}", "SK": f"EVENT#{evt['when']}#{evt['eventId']}", **evt})
        return {"case": _attach_photo_url(case), "reassignedTo": None}

    if action in ("EN_ROUTE", "ON_SCENE", "RESCUED", "TRANSPORTING", "HANDED_OVER", "RESOLVED"):
        validate_transition(from_state, action, reason=reason)
        case["status"] = action
        asg["status"] = action
        case["currentAssignment"] = asg
        if action in ("RESOLVED", "HANDED_OVER"):
            if action == "RESOLVED":
                vol["activeLoad"] = max(0, int(vol.get("activeLoad", 1)) - 1)
                if vol["activeLoad"] < int(vol.get("maxLoad", 2)):
                    vol["status"] = "AVAILABLE"
                # Release/convert reservation if shelter was reserved
                if case.get("reservedShelterId"):
                    _complete_shelter_reservation(store, case["reservedShelterId"], case_id)
        store.put_item(vol)
        case["updatedAt"] = now_iso
        case["version"] = int(case.get("version", 1)) + 1
        store.put_item(case)
        evt = build_event(
            case_id=case_id,
            actor=volunteer_id,
            from_state=from_state,
            to_state=action,
            reason=reason or f"Volunteer marked {action}",
        )
        store.put_item({"PK": f"CASE#{case_id}", "SK": f"EVENT#{evt['when']}#{evt['eventId']}", **evt})
        return {"case": _attach_photo_url(case), "volunteer": vol}

    raise InvalidTransitionError(f"Unsupported volunteer action: {action}")


def transition_case_state(case_id: str, to_state: str, actor: str = "coordinator", reason: str = "", expected_version: int | None = None) -> dict[str, Any]:
    store = get_store()
    case = store.get_item(f"CASE#{case_id}", "META")
    if not case:
        raise KeyError(f"Case {case_id} not found")
    if expected_version is not None and int(case.get("version", 1)) != int(expected_version):
        raise ValueError("Version conflict: refresh case first")
    from_state = case["status"]
    validate_transition(from_state, to_state, reason=reason)
    case["status"] = to_state
    if to_state in ("CLOSED", "REJECTED"):
        case["GSI1PK"] = f"CASE#{to_state}"
    case["updatedAt"] = _now_iso()
    case["version"] = int(case.get("version", 1)) + 1
    store.put_item(case)

    evt = build_event(
        case_id=case_id,
        actor=actor,
        from_state=from_state,
        to_state=to_state,
        reason=reason or f"Coordinator transitioned to {to_state}",
    )
    store.put_item({"PK": f"CASE#{case_id}", "SK": f"EVENT#{evt['when']}#{evt['eventId']}", **evt})
    return {"case": _attach_photo_url(case), "event": evt}


def escalate_112(case_id: str, actor: str = "coordinator") -> dict[str, Any]:
    store = get_store()
    case = store.get_item(f"CASE#{case_id}", "META")
    if not case:
        raise KeyError(f"Case {case_id} not found")
    now_iso = _now_iso()
    case["escalated112"] = True
    case["escalated112At"] = now_iso
    case["updatedAt"] = now_iso
    case["version"] = int(case.get("version", 1)) + 1
    store.put_item(case)

    evt = build_event(
        case_id=case_id,
        actor=actor,
        from_state=case["status"],
        to_state=case["status"],
        reason="Manual 112 emergency escalation prepared (operator initiates tel:112 call)",
        metadata={"lat": case["lat"], "lon": case["lon"], "priorityBand": case["priorityBand"]},
    )
    store.put_item({"PK": f"CASE#{case_id}", "SK": f"EVENT#{evt['when']}#{evt['eventId']}", **evt})
    return {
        "case": _attach_photo_url(case),
        "summary": f"[{case['priorityBand']}] {case['category']} at {case['locationLabel']} ({case['lat']:.5f}, {case['lon']:.5f}) - {case['translatedText']}",
        "telHref": "tel:112",
    }


def run_sla_sweep(force_case_id: str | None = None) -> dict[str, Any]:
    store = get_store()
    now = _now_dt()
    cases = store.scan_prefix("CASE#")
    volunteers = store.scan_prefix("VOLUNTEER#")
    reassigned: list[dict[str, Any]] = []

    for case in cases:
        if case.get("status") != "OFFERED":
            continue
        if force_case_id and case["id"] != force_case_id:
            continue
        asg = case.get("currentAssignment") or {}
        if not asg:
            continue
        exp = _parse_iso(asg.get("expiresAt"))
        is_forced = force_case_id == case["id"]
        if not is_forced and exp > now:
            continue

        # Mark current offer expired and flag case SLA breached
        timed_out_vol = asg.get("volunteerId")
        excluded = list(case.get("excludedVolunteerIds", []))
        if timed_out_vol and timed_out_vol not in excluded:
            excluded.append(timed_out_vol)
        case["excludedVolunteerIds"] = excluded
        case["slaBreached"] = True
        asg["status"] = "EXPIRED"
        case["currentAssignment"] = asg

        exp_evt = build_event(
            case_id=case["id"],
            actor="sla-sweeper",
            from_state="OFFERED",
            to_state="OFFERED",
            reason=f"Offer to {asg.get('volunteerName') or timed_out_vol} EXPIRED (SLA timeout)",
            metadata={"expiredVolunteerId": timed_out_vol, "forced": is_forced},
        )
        store.put_item({"PK": f"CASE#{case['id']}", "SK": f"EVENT#{exp_evt['when']}#{exp_evt['eventId']}", **exp_evt})

        # Pick backup volunteer or next highest ranked eligible volunteer
        next_vol_id = asg.get("backupVolunteerId")
        if not next_vol_id or next_vol_id in excluded:
            ranked = rank_volunteers(case, volunteers, excluded_volunteer_ids=set(excluded))
            next_vol_id = ranked["eligible"][0]["volunteerId"] if ranked["eligible"] else None

        if next_vol_id:
            _create_offer_for_case(
                store,
                case,
                volunteer_id=next_vol_id,
                backup_volunteer_id=None,
                actor="sla-sweeper",
                reason=f"Auto-reassigned to backup {next_vol_id} after SLA timeout",
            )
            reassigned.append({"caseId": case["id"], "expiredVolunteerId": timed_out_vol, "newVolunteerId": next_vol_id})
        else:
            case["status"] = "VERIFIED"
            case["updatedAt"] = _now_iso()
            case["version"] = int(case.get("version", 1)) + 1
            store.put_item(case)
            reassigned.append({"caseId": case["id"], "expiredVolunteerId": timed_out_vol, "newVolunteerId": None})

    # Also expire stale 45-minute shelter bed reservations
    _expire_shelter_reservations(store)
    return {"reassigned": reassigned, "checkedAt": now.isoformat()}


def _expire_shelter_reservations(store) -> None:
    now = _now_dt()
    for s in store.scan_prefix("SHELTER#"):
        changed = False
        new_res = []
        for r in s.get("reservations", []):
            if r.get("status") == "ACTIVE" and _parse_iso(r.get("expiresAt")) <= now:
                r["status"] = "EXPIRED"
                if r.get("subjectType") == "ANIMAL":
                    s["animalReserved"] = max(0, int(s.get("animalReserved", 0)) - 1)
                else:
                    s["humanReserved"] = max(0, int(s.get("humanReserved", 0)) - 1)
                changed = True
            new_res.append(r)
        if changed:
            s["reservations"] = new_res
            store.put_item(s)


def _complete_shelter_reservation(store, shelter_id: str, case_id: str) -> None:
    s = store.get_item(f"SHELTER#{shelter_id}", "META")
    if not s:
        return
    changed = False
    for r in s.get("reservations", []):
        if r.get("caseId") == case_id and r.get("status") == "ACTIVE":
            r["status"] = "COMPLETED"
            if r.get("subjectType") == "ANIMAL":
                s["animalReserved"] = max(0, int(s.get("animalReserved", 0)) - 1)
                s["animalOccupied"] = min(int(s.get("animalCapacity", 0)), int(s.get("animalOccupied", 0)) + 1)
            else:
                s["humanReserved"] = max(0, int(s.get("humanReserved", 0)) - 1)
                s["humanOccupied"] = min(int(s.get("humanCapacity", 0)), int(s.get("humanOccupied", 0)) + 1)
            changed = True
    if changed:
        s["updatedAt"] = _now_iso()
        store.put_item(s)


def list_shelters() -> list[dict[str, Any]]:
    store = get_store()
    _expire_shelter_reservations(store)
    shelters = store.scan_prefix("SHELTER#")
    now = _now_dt()
    out = []
    for s in shelters:
        item = dict(s)
        age_hours = (now - _parse_iso(item.get("updatedAt"))).total_seconds() / 3600.0
        item["isStale"] = age_hours >= 4.0
        item["humanFree"] = max(0, int(item.get("humanCapacity", 0)) - int(item.get("humanOccupied", 0)) - int(item.get("humanReserved", 0)))
        item["animalFree"] = max(0, int(item.get("animalCapacity", 0)) - int(item.get("animalOccupied", 0)) - int(item.get("animalReserved", 0)))
        inv = item.get("inventory", {})
        item["lowStock"] = int(inv.get("BLANKET", 0)) < 10 or int(inv.get("FOOD_PACKET", 0)) < 15
        out.append(item)
    out.sort(key=lambda x: x["id"])
    return out


def adjust_shelter_occupancy(shelter_id: str, subject_type: str, delta: int) -> dict[str, Any]:
    store = get_store()
    s = store.get_item(f"SHELTER#{shelter_id}", "META")
    if not s:
        raise KeyError(f"Shelter {shelter_id} not found")
    subj = subject_type.upper()
    if subj == "ANIMAL":
        cap = int(s.get("animalCapacity", 0))
        occ = max(0, min(cap, int(s.get("animalOccupied", 0)) + int(delta)))
        s["animalOccupied"] = occ
    else:
        cap = int(s.get("humanCapacity", 0))
        occ = max(0, min(cap, int(s.get("humanOccupied", 0)) + int(delta)))
        s["humanOccupied"] = occ
    s["updatedAt"] = _now_iso()
    store.put_item(s)
    return s


def reserve_shelter_bed(shelter_id: str, *, case_id: str | None = None, subject_type: str = "HUMAN") -> dict[str, Any]:
    store = get_store()
    s = store.get_item(f"SHELTER#{shelter_id}", "META")
    if not s:
        raise KeyError(f"Shelter {shelter_id} not found")
    subj = subject_type.upper()
    if subj == "ANIMAL":
        free = int(s.get("animalCapacity", 0)) - int(s.get("animalOccupied", 0)) - int(s.get("animalReserved", 0))
        if free <= 0:
            raise ValueError("No free animal kennel beds available at this shelter")
        s["animalReserved"] = int(s.get("animalReserved", 0)) + 1
    else:
        free = int(s.get("humanCapacity", 0)) - int(s.get("humanOccupied", 0)) - int(s.get("humanReserved", 0))
        if free <= 0:
            raise ValueError("No free human beds available at this shelter")
        s["humanReserved"] = int(s.get("humanReserved", 0)) + 1

    now = _now_dt()
    res = {
        "reservationId": f"RES-{uuid.uuid4().hex[:8].upper()}",
        "caseId": case_id or "WALKIN",
        "subjectType": subj,
        "status": "ACTIVE",
        "createdAt": now.isoformat(),
        "expiresAt": (now + timedelta(minutes=BED_RESERVE_MINUTES)).isoformat(),
    }
    res_list = list(s.get("reservations", []))
    res_list.append(res)
    s["reservations"] = res_list
    s["updatedAt"] = now.isoformat()
    store.put_item(s)
    return res


def adjust_shelter_inventory(shelter_id: str, blanket_delta: int = 0, food_delta: int = 0) -> dict[str, Any]:
    store = get_store()
    s = store.get_item(f"SHELTER#{shelter_id}", "META")
    if not s:
        raise KeyError(f"Shelter {shelter_id} not found")
    inv = dict(s.get("inventory", {"BLANKET": 0, "FOOD_PACKET": 0}))
    inv["BLANKET"] = max(0, int(inv.get("BLANKET", 0)) + int(blanket_delta))
    inv["FOOD_PACKET"] = max(0, int(inv.get("FOOD_PACKET", 0)) + int(food_delta))
    s["inventory"] = inv
    s["updatedAt"] = _now_iso()
    store.put_item(s)
    return s


def list_volunteers() -> list[dict[str, Any]]:
    store = get_store()
    vols = store.scan_prefix("VOLUNTEER#")
    now = _now_dt()
    cases = store.scan_prefix("CASE#")
    out = []
    for v in vols:
        item = dict(v)
        age_min = (now - _parse_iso(item.get("lastSeenAt"))).total_seconds() / 60.0
        item["isStale"] = age_min > 5.0
        assigned_cases = []
        for c in cases:
            asg = c.get("currentAssignment") or {}
            if asg.get("volunteerId") == v["id"] and c.get("status") not in ("CLOSED", "REJECTED", "RESOLVED"):
                c_view = dict(c)
                # Privacy: expose reporter phone to volunteer ONLY after accepting
                if c.get("status") == "OFFERED":
                    c_view["phone"] = None
                assigned_cases.append(c_view)
        item["assignedCases"] = assigned_cases
        out.append(item)
    out.sort(key=lambda x: x["id"])
    return out


def poll_weather_sachet() -> dict[str, Any]:
    store = get_store()
    cur = _get_weather_state(store)
    res = fetch_sachet_cold_alerts()
    cur.update(res)
    if not cur.get("manualOverride"):
        _rescore_open_items(store, _weather_level(cur))
    store.put_item(cur)
    return cur


def set_weather_mode(mode: str, manual_override: bool = True) -> dict[str, Any]:
    store = get_store()
    cur = _get_weather_state(store)
    clean_mode = mode.upper()
    if clean_mode not in ("SEVERE", "ORANGE", "YELLOW", "NONE", "OFF"):
        raise ValueError("Invalid alert mode")
    if clean_mode == "OFF":
        clean_mode = "NONE"
    cur["alertMode"] = clean_mode
    cur["manualOverride"] = bool(manual_override)
    cur["updatedAt"] = _now_iso()
    if clean_mode != "NONE":
        cur["expiresAt"] = (_now_dt() + timedelta(hours=6)).isoformat()
    store.put_item(cur)
    _rescore_open_items(store, _weather_level(cur))
    return cur


def _rescore_open_items(store, weather_level: str) -> None:
    for r in store.scan_prefix("REPORT#"):
        if r.get("status") == "RECEIVED":
            _rescore_record(r, weather_level)
            store.put_item(r)
    for c in store.scan_prefix("CASE#"):
        if c.get("status") not in ("CLOSED", "REJECTED"):
            _rescore_record(c, weather_level)
            store.put_item(c)


def get_dashboard(public_mode: bool = False) -> dict[str, Any]:
    store = get_store()
    _expire_shelter_reservations(store)
    reports = list_reports()
    cases = list_cases(include_closed=True)
    shelters = list_shelters()
    volunteers = list_volunteers()
    weather = _get_weather_state(store)

    pending_reports = [r for r in reports if r.get("status") == "RECEIVED"]
    active_cases = [c for c in cases if c.get("status") not in ("CLOSED", "REJECTED")]
    closed_cases = [c for c in cases if c.get("status") == "CLOSED"]
    free_vols = [v for v in volunteers if v.get("status") == "AVAILABLE" and v.get("verified")]
    free_human_beds = sum(s["humanFree"] for s in shelters)
    free_animal_beds = sum(s["animalFree"] for s in shelters)
    blankets_total = sum(int(s.get("inventory", {}).get("BLANKET", 0)) for s in shelters)
    sla_breaches = sum(1 for c in active_cases if c.get("slaBreached"))

    needs_attention = []
    for r in pending_reports:
        needs_attention.append(r)
    for c in active_cases:
        needs_attention.append(c)
    needs_attention.sort(key=lambda x: (-float(x.get("priorityScore", 0)), x.get("createdAt", "")))

    if public_mode:
        safe_cases = []
        for c in needs_attention:
            clat, clon = coarsen_coords(c["lat"], c["lon"])
            safe_cases.append(
                {
                    "id": c["id"],
                    "entityType": c["entityType"],
                    "category": c["category"],
                    "priorityBand": c["priorityBand"],
                    "priorityScore": c["priorityScore"],
                    "lat": clat,
                    "lon": clon,
                    "status": c["status"],
                }
            )
        return {
            "weather": weather,
            "mapItems": safe_cases,
            "shelters": shelters,
        }

    return {
        "kpis": {
            "pendingReports": len(pending_reports),
            "activeCases": len(active_cases),
            "closedCases": len(closed_cases),
            "freeVolunteers": len(free_vols),
            "totalVolunteers": len(volunteers),
            "freeHumanBeds": free_human_beds,
            "freeAnimalBeds": free_animal_beds,
            "freeBeds": free_human_beds + free_animal_beds,
            "blanketsInStock": blankets_total,
            "slaBreaches": sla_breaches,
        },
        "weather": weather,
        "needsAttention": needs_attention,
        "reports": reports,
        "cases": cases,
        "volunteers": volunteers,
        "shelters": shelters,
    }


def seed_users(force_upsert: bool = True) -> int:
    store = get_store()
    users = build_demo_users()
    for u in users:
        pk = f"USER#{u['email'].lower()}"
        if not force_upsert and store.get_item(pk, "META"):
            continue
        store.put_item(
            {
                "PK": pk,
                "SK": "META",
                "GSI1PK": "ENTITY#USER",
                "GSI1SK": u["email"].lower(),
                **u,
            }
        )
    return len(users)


def ensure_demo_users() -> None:
    store = get_store()
    if not store.get_item("USER#coordinator@demo.in", "META"):
        seed_users(force_upsert=False)


def login_user(email: str, password: str, client_ip: str = "unknown") -> dict[str, Any]:
    if not check_rate_limit(client_ip):
        raise PermissionError("Too many login attempts. Please wait a minute and try again.")
    clean_email = (email or "").strip().lower()
    if not clean_email or not password:
        raise ValueError("Invalid email or password")
    ensure_demo_users()
    store = get_store()
    user = store.get_item(f"USER#{clean_email}", "META")
    if not user or not verify_password(password, str(user.get("passwordHash", ""))):
        raise ValueError("Invalid email or password")
    token = create_jwt(user)
    return {"token": token, "user": public_user_dict(user)}


def seed_database() -> dict[str, Any]:
    store = get_store()
    # Preserve USER# records so re-seeding mid-demo never logs out a signed-in coordinator
    store.clear_all(preserve_prefixes=("USER#",))
    data = build_seed_dataset()
    user_count = seed_users(force_upsert=True)
    for v in data["volunteers"]:
        store.put_item({"PK": f"VOLUNTEER#{v['id']}", "SK": "META", "GSI1PK": "ENTITY#VOLUNTEER", "GSI1SK": v["id"], **v})
    for s in data["shelters"]:
        store.put_item({"PK": f"SHELTER#{s['id']}", "SK": "META", "GSI1PK": "ENTITY#SHELTER", "GSI1SK": s["id"], **s})
    for r in data["reports"]:
        store.put_item(
            {
                "PK": f"REPORT#{r['id']}",
                "SK": "META",
                "GSI1PK": f"STATUS#{r['status']}",
                "GSI1SK": _gsi_sort_key(r["priorityScore"], r["createdAt"]),
                **r,
            }
        )
    for c in data["cases"]:
        store.put_item(
            {
                "PK": f"CASE#{c['id']}",
                "SK": "META",
                "GSI1PK": f"CASE#{c['status']}",
                "GSI1SK": _gsi_sort_key(c["priorityScore"], c["createdAt"]),
                **c,
            }
        )
    store.put_item({"PK": "WEATHER#ACTIVE", "SK": "META", **data["weather"]})
    return {
        "volunteers": len(data["volunteers"]),
        "shelters": len(data["shelters"]),
        "reports": len(data["reports"]),
        "historicalCases": len(data["cases"]),
        "users": user_count,
    }


def inject_demo_scenario() -> dict[str, Any]:
    """Inject 2 realistic Delhi NCR reports (Hindi elderly cold report + nearby duplicate) for live demo."""
    r1 = create_report(
        {
            "category": "PERSON_COLD",
            "description": "कश्मीरी गेट मेट्रो स्टेशन के बाहर एक बुजुर्ग व्यक्ति ठंड में बेहोश पड़ा है, कंबल नहीं है",
            "lat": 28.6674,
            "lon": 77.2281,
            "locationLabel": "Kashmiri Gate Metro Gate 1",
            "phone": "+91-9811223344",
            "hasPhoto": True,
            "exposureHours": 5.0,
            "simulated": True,
        }
    )
    r2 = create_report(
        {
            "category": "PERSON_COLD",
            "description": "Kashmiri Gate metro station ke bahar elderly person shivering unconscious in severe cold",
            "lat": 28.6678,
            "lon": 77.2285,
            "locationLabel": "Kashmiri Gate Footpath",
            "phone": "+91-9811223355",
            "hasPhoto": False,
            "exposureHours": 4.5,
            "simulated": True,
        }
    )
    return {"created": [r1["report"], r2["report"]]}
