import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from datetime import datetime, timezone
from typing import Any


JWT_TTL_SECONDS = 12 * 3600
RATE_LIMIT_MAX_ATTEMPTS = 10
RATE_LIMIT_WINDOW_SECONDS = 60

_LOGIN_ATTEMPTS: dict[str, list[float]] = {}


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    pad = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + pad)


def get_jwt_secret() -> str:
    secret = os.environ.get("JWT_SECRET", "").strip()
    if secret:
        return secret
    # Local development fallback only when JWT_SECRET is not configured
    return "winterrescue-local-dev-secret-change-in-prod"


def hash_password(password: str, iterations: int = 120_000) -> str:
    """Hash password using stdlib PBKDF2-HMAC-SHA256."""
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), iterations)
    return f"pbkdf2_sha256${iterations}${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algo, iter_str, salt, hex_dk = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), iterations)
        return hmac.compare_digest(dk.hex(), hex_dk)
    except Exception:
        return False


def create_jwt(user: dict[str, Any], ttl_seconds: int = JWT_TTL_SECONDS) -> str:
    now = int(time.time())
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "sub": user["userId"],
        "email": user["email"],
        "name": user["name"],
        "role": user["role"],
        "volunteerId": user.get("volunteerId"),
        "shelterId": user.get("shelterId"),
        "iat": now,
        "exp": now + ttl_seconds,
    }
    h_enc = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p_enc = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{h_enc}.{p_enc}".encode("ascii")
    sig = hmac.new(get_jwt_secret().encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{h_enc}.{p_enc}.{_b64url_encode(sig)}"


def verify_jwt(token: str) -> dict[str, Any] | None:
    if not token or token.count(".") != 2:
        return None
    try:
        h_enc, p_enc, s_enc = token.split(".")
        signing_input = f"{h_enc}.{p_enc}".encode("ascii")
        expected_sig = hmac.new(get_jwt_secret().encode("utf-8"), signing_input, hashlib.sha256).digest()
        actual_sig = _b64url_decode(s_enc)
        if not hmac.compare_digest(expected_sig, actual_sig):
            return None
        payload = json.loads(_b64url_decode(p_enc).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def check_rate_limit(client_ip: str) -> bool:
    """Return True if request is allowed, False if rate limit exceeded (10 attempts/min per IP)."""
    now = time.time()
    cutoff = now - RATE_LIMIT_WINDOW_SECONDS
    key = client_ip or "unknown"
    attempts = [t for t in _LOGIN_ATTEMPTS.get(key, []) if t > cutoff]
    if len(attempts) >= RATE_LIMIT_MAX_ATTEMPTS:
        _LOGIN_ATTEMPTS[key] = attempts
        return False
    attempts.append(now)
    _LOGIN_ATTEMPTS[key] = attempts
    return True


def reset_rate_limits() -> None:
    _LOGIN_ATTEMPTS.clear()


def public_user_dict(user: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": user.get("userId") or user.get("sub"),
        "email": user.get("email"),
        "name": user.get("name"),
        "role": user.get("role"),
        "volunteerId": user.get("volunteerId"),
        "shelterId": user.get("shelterId"),
    }


def build_demo_users() -> list[dict[str, Any]]:
    """Build demo accounts for Delhi NCR hackathon scenario (password: Demo@123)."""
    now_iso = datetime.now(timezone.utc).isoformat()
    # Compute one PBKDF2 hash per demo seed (same password, faster cold seed)
    demo_hash = hash_password("Demo@123")

    users: list[dict[str, Any]] = [
        {
            "userId": "USR-COORD-1",
            "email": "coordinator@demo.in",
            "name": "Asha Verma",
            "role": "COORDINATOR",
            "volunteerId": None,
            "shelterId": None,
            "passwordHash": demo_hash,
            "createdAt": now_iso,
        },
        {
            "userId": "USR-SENIOR-1",
            "email": "senior@demo.in",
            "name": "Rohit Mehra",
            "role": "SENIOR",
            "volunteerId": None,
            "shelterId": None,
            "passwordHash": demo_hash,
            "createdAt": now_iso,
        },
    ]

    vol_names = [
        ("VOL-01", "Priya Sharma"),
        ("VOL-02", "Imran Khan"),
        ("VOL-03", "Neha Gupta"),
        ("VOL-04", "Priya Kapoor"),
        ("VOL-05", "Vikram Singh"),
        ("VOL-06", "Kabir Khan"),
        ("VOL-07", "Ananya Iyer"),
        ("VOL-08", "Deepak Yadav"),
        ("VOL-09", "Sana Siddiqui"),
        ("VOL-10", "Manish Tiwari"),
        ("VOL-11", "Riya Nair"),
        ("VOL-12", "Arjun Malhotra"),
        ("VOL-13", "Kiran Bedi"),
        ("VOL-14", "Tarun Chauhan"),
        ("VOL-15", "Simran Kaur"),
    ]
    for i, (vol_id, vname) in enumerate(vol_names, start=1):
        users.append(
            {
                "userId": f"USR-VOL-{i:02d}",
                "email": f"vol{i:02d}@demo.in",
                "name": vname,
                "role": "VOLUNTEER",
                "volunteerId": vol_id,
                "shelterId": None,
                "passwordHash": demo_hash,
                "createdAt": now_iso,
            }
        )

    shelter_names = [
        ("SHL-01", "Kashmiri Gate Shelter Staff"),
        ("SHL-02", "Sarai Kale Khan Shelter Staff"),
        ("SHL-03", "AIIMS Hub Shelter Staff"),
        ("SHL-04", "Anand Vihar Shelter Staff"),
        ("SHL-05", "Friendicoes Animal Clinic Staff"),
        ("SHL-06", "CP Animal Ward Staff"),
    ]
    for i, (shl_id, sname) in enumerate(shelter_names, start=1):
        users.append(
            {
                "userId": f"USR-SHL-{i}",
                "email": f"shelter{i}@demo.in",
                "name": sname,
                "role": "SHELTER",
                "volunteerId": None,
                "shelterId": shl_id,
                "passwordHash": demo_hash,
                "createdAt": now_iso,
            }
        )

    return users
