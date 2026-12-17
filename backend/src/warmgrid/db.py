"""DynamoDB clients, single-table key builders, and type conversion helpers."""

from datetime import datetime, timezone
from decimal import Decimal
from typing import Any
import uuid

import boto3
from boto3.dynamodb.conditions import Key

from .config import DEFAULT_SKU, get_table_name


def get_ddb_client():
    return boto3.client("dynamodb")


def get_ddb_resource():
    return boto3.resource("dynamodb")


def get_table():
    return get_ddb_resource().Table(get_table_name())


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def iso_now() -> str:
    return utc_now().isoformat()


def new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


def new_short_assignment_id() -> str:
    """Compact railway-board style assignment ID (e.g. A-4F9)."""
    return f"A-{uuid.uuid4().hex[:3].upper()}"


def new_txn_id() -> str:
    return uuid.uuid4().hex[:6]


def hub_pk(hub_id: str) -> str:
    return f"HUB#{hub_id}"


def shelter_pk(shelter_id: str) -> str:
    return f"SHELTER#{shelter_id}"


def sku_sk(sku: str = DEFAULT_SKU) -> str:
    return f"SKU#{sku}"


def assign_pk(assignment_id: str) -> str:
    return f"ASSIGN#{assignment_id}"


def idemp_pk(key: str) -> str:
    return f"IDEMP#{key}"


def from_ddb(obj: Any) -> Any:
    """Recursively convert DynamoDB Decimals into ints/floats for JSON serialization."""
    if isinstance(obj, list):
        return [from_ddb(v) for v in obj]
    if isinstance(obj, dict):
        return {k: from_ddb(v) for k, v in obj.items()}
    if isinstance(obj, Decimal):
        return int(obj) if obj % 1 == 0 else float(obj)
    return obj


def query_gsi1(gsi1_pk: str, table=None) -> list[dict]:
    """Query all items for a logical partition on GSI1."""
    tbl = table or get_table()
    items: list[dict] = []
    kwargs: dict[str, Any] = {
        "IndexName": "GSI1",
        "KeyConditionExpression": Key("GSI1PK").eq(gsi1_pk),
    }
    while True:
        resp = tbl.query(**kwargs)
        items.extend(from_ddb(resp.get("Items", [])))
        last_key = resp.get("LastEvaluatedKey")
        if not last_key:
            break
        kwargs["ExclusiveStartKey"] = last_key
    return items


def query_audit_events(limit: int = 50, table=None) -> list[dict]:
    """Fetch most recent global audit events in reverse chronological order."""
    tbl = table or get_table()
    resp = tbl.query(
        KeyConditionExpression=Key("PK").eq("AUDIT#GLOBAL"),
        ScanIndexForward=False,
        Limit=limit,
    )
    return from_ddb(resp.get("Items", []))
