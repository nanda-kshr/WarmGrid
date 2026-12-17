"""Configuration constants and domain exceptions for WarmGrid."""

import os

DEFAULT_SKU = "THERMAL_BLANKET"

URGENCY_TIERS = ("CRITICAL", "HIGH", "MEDIUM")

# Unmet-demand penalties used in Min-Cost-Flow optimization.
# Larger penalty forces the solver to serve CRITICAL outer shelters before MEDIUM central ones.
URGENCY_PENALTY = {
    "CRITICAL": 20_000,
    "HIGH": 4_000,
    "MEDIUM": 1_000,
}

# Edge transport cost per km (integer scale required by networkx.min_cost_flow).
DISTANCE_COST_PER_KM = 10

# Assignment lifecycle states
STATUS_RESERVED = "RESERVED"
STATUS_IN_TRANSIT = "IN_TRANSIT"
STATUS_EXPIRED = "EXPIRED"
STATUS_DELIVERED = "DELIVERED"
STATUS_PARTIAL_DISPUTED = "PARTIAL_DISPUTED"
STATUS_RECONCILED = "RECONCILED"


def get_table_name() -> str:
    return os.environ.get("TABLE_NAME", "WarmGridTable-prod")


def get_default_lease_seconds() -> int:
    return int(os.environ.get("DEFAULT_LEASE_SECONDS", "900"))


class WarmGridError(Exception):
    """Base error carrying an HTTP status code and machine-readable code."""

    status_code = 500
    error_code = "INTERNAL_ERROR"

    def __init__(self, message: str, details: dict | None = None):
        super().__init__(message)
        self.message = message
        self.details = details or {}


class ValidationError(WarmGridError):
    status_code = 400
    error_code = "VALIDATION_ERROR"


class NotFoundError(WarmGridError):
    status_code = 404
    error_code = "NOT_FOUND"


class ConflictError(WarmGridError):
    status_code = 409
    error_code = "CONFLICT"
