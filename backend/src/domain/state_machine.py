from datetime import datetime, timezone
import uuid
from typing import Any


CASE_STATES = [
    "RECEIVED",
    "VERIFIED",
    "OFFERED",
    "ASSIGNED",
    "EN_ROUTE",
    "ON_SCENE",
    "RESCUED",
    "TRANSPORTING",
    "HANDED_OVER",
    "RESOLVED",
    "CLOSED",
    "REJECTED",
]

ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    "RECEIVED": {"VERIFIED", "REJECTED"},
    "VERIFIED": {"OFFERED", "REJECTED"},
    "OFFERED": {"ASSIGNED", "OFFERED", "VERIFIED", "REJECTED"},
    "ASSIGNED": {"EN_ROUTE", "OFFERED", "REJECTED"},
    "EN_ROUTE": {"ON_SCENE", "OFFERED"},
    "ON_SCENE": {"RESCUED", "RESOLVED"},
    "RESCUED": {"TRANSPORTING", "HANDED_OVER", "RESOLVED"},
    "TRANSPORTING": {"HANDED_OVER", "RESOLVED"},
    "HANDED_OVER": {"RESOLVED"},
    "RESOLVED": {"CLOSED"},
    "CLOSED": set(),
    "REJECTED": set(),
}


class InvalidTransitionError(ValueError):
    pass


def validate_transition(from_state: str, to_state: str, reason: str | None = None) -> None:
    if from_state not in ALLOWED_TRANSITIONS:
        raise InvalidTransitionError(f"Unknown current state: {from_state}")
    if to_state not in ALLOWED_TRANSITIONS[from_state]:
        raise InvalidTransitionError(f"Invalid transition: {from_state} -> {to_state}")
    if to_state == "REJECTED" and not (reason or "").strip():
        raise InvalidTransitionError("Rejection requires a non-empty reason")


def build_event(
    *,
    case_id: str,
    actor: str,
    from_state: str,
    to_state: str,
    reason: str = "",
    metadata: dict[str, Any] | None = None,
) -> dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    return {
        "eventId": f"EVT-{uuid.uuid4().hex[:10].upper()}",
        "caseId": case_id,
        "who": actor,
        "when": now,
        "from": from_state,
        "to": to_state,
        "reason": reason,
        "metadata": metadata or {},
    }
