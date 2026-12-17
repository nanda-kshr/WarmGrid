"""Atomic DynamoDB TransactWriteItems workflows for WarmGrid."""

from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
import threading
from typing import Any, Callable

from aws_lambda_powertools import Logger
from boto3.dynamodb.types import TypeSerializer
from botocore.exceptions import ClientError

from .config import (
    DEFAULT_SKU,
    STATUS_DELIVERED,
    STATUS_EXPIRED,
    STATUS_IN_TRANSIT,
    STATUS_PARTIAL_DISPUTED,
    STATUS_RECONCILED,
    STATUS_RESERVED,
    ConflictError,
    NotFoundError,
    ValidationError,
    get_default_lease_seconds,
    get_table_name,
)
from .db import (
    assign_pk,
    from_ddb,
    get_ddb_client,
    get_table,
    hub_pk,
    idemp_pk,
    new_id,
    shelter_pk,
    sku_sk,
    utc_now,
)
from .invariant import compute_invariant_report
from .scheduler import create_lease_schedule, delete_lease_schedule

logger = Logger(child=True)
_serializer = TypeSerializer()


def _ddb_val(value: Any) -> dict:
    return _serializer.serialize(value)


def _ddb_item(item: dict[str, Any]) -> dict[str, dict]:
    return {k: _ddb_val(v) for k, v in item.items()}


def _get_required_item(table, pk: str, sk: str, label: str) -> dict:
    resp = table.get_item(Key={"PK": pk, "SK": sk})
    item = resp.get("Item")
    if not item:
        raise NotFoundError(f"{label} not found: {pk}/{sk}")
    return from_ddb(item)


def _build_audit_put(
    table_name: str,
    event_type: str,
    actor: str,
    now_iso: str,
    assignment_id: str | None = None,
    hub_id: str | None = None,
    shelter_id: str | None = None,
    sku: str = DEFAULT_SKU,
    qty: int = 0,
    details: dict | None = None,
) -> dict:
    event_id = new_id("EVT")
    item: dict[str, Any] = {
        "PK": "AUDIT#GLOBAL",
        "SK": f"{now_iso}#{event_id}",
        "GSI1PK": f"AUDIT#ASSIGN#{assignment_id}" if assignment_id else "AUDIT#SYSTEM",
        "GSI1SK": f"{now_iso}#{event_id}",
        "entity_type": "AUDIT",
        "event_id": event_id,
        "event_type": event_type,
        "actor": actor,
        "sku": sku,
        "qty": qty,
        "details": details or {},
        "created_at": now_iso,
    }
    if assignment_id:
        item["assignment_id"] = assignment_id
    if hub_id:
        item["hub_id"] = hub_id
    if shelter_id:
        item["shelter_id"] = shelter_id
    return {"Put": {"TableName": table_name, "Item": _ddb_item(item)}}


def _raise_for_tx_cancel(exc: ClientError, context: str, details: dict | None = None) -> None:
    if exc.response.get("Error", {}).get("Code") != "TransactionCanceledException":
        raise exc
    reasons = exc.response.get("CancellationReasons", [])
    logger.warning(
        "DynamoDB TransactionCanceledException",
        extra={"context": context, "reasons": reasons, **(details or {})},
    )
    raise ConflictError(
        f"Transaction conflict during {context}",
        details={"reasons": reasons, **(details or {})},
    ) from exc


def claim_stock(
    hub_id: str,
    shelter_id: str,
    qty: int,
    volunteer_id: str,
    idempotency_key: str | None = None,
    sku: str = DEFAULT_SKU,
    lease_seconds: int | None = None,
    table=None,
    ddb_client=None,
    schedule_fn: Callable[[str, int, str], str | None] | None = None,
) -> dict:
    """Atomically reserve stock from a hub for a shelter and create a leased assignment."""
    if not isinstance(qty, int) or qty <= 0:
        raise ValidationError("qty must be a positive integer")
    if not hub_id or not shelter_id or not volunteer_id:
        raise ValidationError("hub_id, shelter_id, and volunteer_id are required")

    tbl = table or get_table()
    client = ddb_client or get_ddb_client()
    table_name = tbl.name if table is not None else get_table_name()
    idem_key = idempotency_key or new_id("IDEM")

    # Fast check for idempotent replay before running transaction
    existing_idem = tbl.get_item(Key={"PK": idemp_pk(idem_key), "SK": "LOCK"}).get("Item")
    if existing_idem:
        snap = from_ddb(existing_idem).get("result_snapshot", {})
        return {**snap, "idempotent_replay": True}

    hub = _get_required_item(tbl, hub_pk(hub_id), sku_sk(sku), "Hub")
    shelter = _get_required_item(tbl, shelter_pk(shelter_id), sku_sk(sku), "Shelter")

    if int(hub["available"]) < qty:
        raise ConflictError(
            f"Insufficient available stock at {hub_id}: requested {qty}, available {hub['available']}",
            details={"hub_id": hub_id, "available": hub["available"], "requested": qty},
        )
    if int(shelter["demand_unmet"]) < qty:
        raise ConflictError(
            f"Requested qty {qty} exceeds shelter {shelter_id} unmet demand {shelter['demand_unmet']}",
            details={"shelter_id": shelter_id, "demand_unmet": shelter["demand_unmet"], "requested": qty},
        )

    now_dt = utc_now()
    now_iso = now_dt.isoformat()
    ttl_sec = int(lease_seconds) if lease_seconds is not None else get_default_lease_seconds()
    if ttl_sec <= 0:
        raise ValidationError("lease_seconds must be positive")
    lease_expires_at = (now_dt + timedelta(seconds=ttl_sec)).isoformat()

    assignment_id = new_id("ASN")
    sched_name = f"warmgrid-lease-{assignment_id}"
    assignment_item = {
        "PK": assign_pk(assignment_id),
        "SK": "META",
        "GSI1PK": f"STATUS#{STATUS_RESERVED}",
        "GSI1SK": f"{now_iso}#{assignment_id}",
        "entity_type": "ASSIGNMENT",
        "assignment_id": assignment_id,
        "volunteer_id": volunteer_id,
        "hub_id": hub_id,
        "shelter_id": shelter_id,
        "sku": sku,
        "qty": qty,
        "delivered_qty": 0,
        "disputed_qty": 0,
        "status": STATUS_RESERVED,
        "lease_expires_at": lease_expires_at,
        "lease_seconds": ttl_sec,
        "schedule_name": sched_name,
        "version": 1,
        "created_at": now_iso,
        "updated_at": now_iso,
    }

    result_payload = {
        "assignment": assignment_item,
        "idempotency_key": idem_key,
        "idempotent_replay": False,
    }

    idem_item = {
        "PK": idemp_pk(idem_key),
        "SK": "LOCK",
        "entity_type": "IDEMPOTENCY",
        "operation": "CLAIM",
        "assignment_id": assignment_id,
        "result_snapshot": result_payload,
        "created_at": now_iso,
    }

    tx_items = [
        {
            "Put": {
                "TableName": table_name,
                "Item": _ddb_item(idem_item),
                "ConditionExpression": "attribute_not_exists(PK)",
            }
        },
        {
            "Update": {
                "TableName": table_name,
                "Key": _ddb_item({"PK": hub_pk(hub_id), "SK": sku_sk(sku)}),
                "UpdateExpression": (
                    "SET available = available - :qty, reserved = reserved + :qty, "
                    "version = version + :one, updated_at = :now"
                ),
                "ConditionExpression": "available >= :qty AND version = :hver",
                "ExpressionAttributeValues": _ddb_item({
                    ":qty": qty,
                    ":one": 1,
                    ":now": now_iso,
                    ":hver": int(hub["version"]),
                }),
            }
        },
        {
            "Update": {
                "TableName": table_name,
                "Key": _ddb_item({"PK": shelter_pk(shelter_id), "SK": sku_sk(sku)}),
                "UpdateExpression": (
                    "SET demand_reserved = demand_reserved + :qty, demand_unmet = demand_unmet - :qty, "
                    "version = version + :one, updated_at = :now"
                ),
                "ConditionExpression": "demand_unmet >= :qty AND version = :sver",
                "ExpressionAttributeValues": _ddb_item({
                    ":qty": qty,
                    ":one": 1,
                    ":now": now_iso,
                    ":sver": int(shelter["version"]),
                }),
            }
        },
        {
            "Put": {
                "TableName": table_name,
                "Item": _ddb_item(assignment_item),
                "ConditionExpression": "attribute_not_exists(PK)",
            }
        },
        _build_audit_put(
            table_name=table_name,
            event_type="CLAIM_CREATED",
            actor=volunteer_id,
            now_iso=now_iso,
            assignment_id=assignment_id,
            hub_id=hub_id,
            shelter_id=shelter_id,
            sku=sku,
            qty=qty,
            details={"lease_expires_at": lease_expires_at, "idempotency_key": idem_key},
        ),
    ]

    try:
        client.transact_write_items(TransactItems=tx_items)
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") == "TransactionCanceledException":
            reasons = exc.response.get("CancellationReasons", [])
            # If index 0 failed, an identical concurrent retry already wrote the lock.
            if reasons and reasons[0].get("Code") == "ConditionalCheckFailed":
                replay = tbl.get_item(Key={"PK": idemp_pk(idem_key), "SK": "LOCK"}).get("Item")
                if replay:
                    return {**from_ddb(replay).get("result_snapshot", {}), "idempotent_replay": True}
        _raise_for_tx_cancel(exc, "claim_stock", {"hub_id": hub_id, "shelter_id": shelter_id, "qty": qty})

    scheduler_impl = schedule_fn or create_lease_schedule
    scheduler_impl(assignment_id, ttl_sec, sched_name)

    logger.info(
        "Claim succeeded",
        extra={"assignment_id": assignment_id, "hub_id": hub_id, "shelter_id": shelter_id, "qty": qty},
    )
    return result_payload


def simulate_claim_race(
    hub_id: str,
    shelter_id: str,
    qty: int,
    volunteer_a: str = "Volunteer-A",
    volunteer_b: str = "Volunteer-B",
    sku: str = DEFAULT_SKU,
    lease_seconds: int | None = None,
    table=None,
    ddb_client=None,
    schedule_fn: Callable[[str, int, str], str | None] | None = None,
) -> dict:
    """Fire two simultaneous DynamoDB claims for the same stock using a thread barrier."""
    barrier = threading.Barrier(2)

    def attempt(volunteer: str) -> dict:
        barrier.wait(timeout=5)
        try:
            res = claim_stock(
                hub_id=hub_id,
                shelter_id=shelter_id,
                qty=qty,
                volunteer_id=volunteer,
                idempotency_key=new_id("RACE"),
                sku=sku,
                lease_seconds=lease_seconds,
                table=table,
                ddb_client=ddb_client,
                schedule_fn=schedule_fn,
            )
            return {"volunteer": volunteer, "outcome": "SUCCESS", "status_code": 201, "data": res}
        except ConflictError as exc:
            return {
                "volunteer": volunteer,
                "outcome": "REJECTED_CONFLICT",
                "status_code": 409,
                "error": exc.message,
                "details": exc.details,
            }

    with ThreadPoolExecutor(max_workers=2) as pool:
        fut_a = pool.submit(attempt, volunteer_a)
        fut_b = pool.submit(attempt, volunteer_b)
        outcomes = [fut_a.result(), fut_b.result()]

    winners = [o for o in outcomes if o["outcome"] == "SUCCESS"]
    losers = [o for o in outcomes if o["outcome"] != "SUCCESS"]
    invariant = compute_invariant_report(table=table, sku=sku)

    return {
        "hub_id": hub_id,
        "shelter_id": shelter_id,
        "contested_qty": qty,
        "outcomes": outcomes,
        "winner": winners[0] if winners else None,
        "loser": losers[0] if losers else None,
        "invariant": invariant,
    }


def confirm_pickup(
    assignment_id: str,
    actor: str = "volunteer",
    table=None,
    ddb_client=None,
    delete_schedule_fn: Callable[[str | None], None] | None = None,
) -> dict:
    """Transition an assignment atomically from RESERVED to IN_TRANSIT."""
    tbl = table or get_table()
    client = ddb_client or get_ddb_client()
    table_name = tbl.name if table is not None else get_table_name()

    asn = _get_required_item(tbl, assign_pk(assignment_id), "META", "Assignment")
    if asn["status"] != STATUS_RESERVED:
        raise ConflictError(f"Cannot pick up assignment in status {asn['status']}")

    now_iso = utc_now().isoformat()
    if asn["lease_expires_at"] <= now_iso:
        raise ConflictError("Pickup lease has already expired")

    hub = _get_required_item(tbl, hub_pk(asn["hub_id"]), sku_sk(asn["sku"]), "Hub")
    qty = int(asn["qty"])

    tx_items = [
        {
            "Update": {
                "TableName": table_name,
                "Key": _ddb_item({"PK": assign_pk(assignment_id), "SK": "META"}),
                "UpdateExpression": (
                    "SET #st = :in_transit, GSI1PK = :gsi1pk, version = version + :one, updated_at = :now"
                ),
                "ConditionExpression": "#st = :reserved AND lease_expires_at > :now AND version = :aver",
                "ExpressionAttributeNames": {"#st": "status"},
                "ExpressionAttributeValues": _ddb_item({
                    ":in_transit": STATUS_IN_TRANSIT,
                    ":gsi1pk": f"STATUS#{STATUS_IN_TRANSIT}",
                    ":reserved": STATUS_RESERVED,
                    ":now": now_iso,
                    ":one": 1,
                    ":aver": int(asn["version"]),
                }),
            }
        },
        {
            "Update": {
                "TableName": table_name,
                "Key": _ddb_item({"PK": hub_pk(asn["hub_id"]), "SK": sku_sk(asn["sku"])}),
                "UpdateExpression": (
                    "SET reserved = reserved - :qty, in_transit = in_transit + :qty, "
                    "version = version + :one, updated_at = :now"
                ),
                "ConditionExpression": "reserved >= :qty AND version = :hver",
                "ExpressionAttributeValues": _ddb_item({
                    ":qty": qty,
                    ":one": 1,
                    ":now": now_iso,
                    ":hver": int(hub["version"]),
                }),
            }
        },
        _build_audit_put(
            table_name=table_name,
            event_type="PICKUP_CONFIRMED",
            actor=actor,
            now_iso=now_iso,
            assignment_id=assignment_id,
            hub_id=asn["hub_id"],
            shelter_id=asn["shelter_id"],
            sku=asn["sku"],
            qty=qty,
        ),
    ]

    try:
        client.transact_write_items(TransactItems=tx_items)
    except ClientError as exc:
        _raise_for_tx_cancel(exc, "confirm_pickup", {"assignment_id": assignment_id})

    cancel_fn = delete_schedule_fn or delete_lease_schedule
    cancel_fn(asn.get("schedule_name"))

    return _get_required_item(tbl, assign_pk(assignment_id), "META", "Assignment")


def expire_lease(
    assignment_id: str,
    actor: str = "eventbridge-scheduler",
    force: bool = False,
    table=None,
    ddb_client=None,
    delete_schedule_fn: Callable[[str | None], None] | None = None,
) -> dict:
    """Release reserved stock if an assignment is still RESERVED when its lease expires."""
    tbl = table or get_table()
    client = ddb_client or get_ddb_client()
    table_name = tbl.name if table is not None else get_table_name()

    asn = _get_required_item(tbl, assign_pk(assignment_id), "META", "Assignment")
    if asn["status"] != STATUS_RESERVED:
        # Safe idempotent no-op if volunteer already picked up or already expired
        return {"expired": False, "reason": f"status_is_{asn['status']}", "assignment": asn}

    now_iso = utc_now().isoformat()
    if not force and asn["lease_expires_at"] > now_iso:
        return {"expired": False, "reason": "lease_still_active", "assignment": asn}

    hub = _get_required_item(tbl, hub_pk(asn["hub_id"]), sku_sk(asn["sku"]), "Hub")
    shelter = _get_required_item(tbl, shelter_pk(asn["shelter_id"]), sku_sk(asn["sku"]), "Shelter")
    qty = int(asn["qty"])

    tx_items = [
        {
            "Update": {
                "TableName": table_name,
                "Key": _ddb_item({"PK": assign_pk(assignment_id), "SK": "META"}),
                "UpdateExpression": (
                    "SET #st = :expired, GSI1PK = :gsi1pk, version = version + :one, updated_at = :now"
                ),
                "ConditionExpression": "#st = :reserved AND version = :aver",
                "ExpressionAttributeNames": {"#st": "status"},
                "ExpressionAttributeValues": _ddb_item({
                    ":expired": STATUS_EXPIRED,
                    ":gsi1pk": f"STATUS#{STATUS_EXPIRED}",
                    ":reserved": STATUS_RESERVED,
                    ":one": 1,
                    ":now": now_iso,
                    ":aver": int(asn["version"]),
                }),
            }
        },
        {
            "Update": {
                "TableName": table_name,
                "Key": _ddb_item({"PK": hub_pk(asn["hub_id"]), "SK": sku_sk(asn["sku"])}),
                "UpdateExpression": (
                    "SET reserved = reserved - :qty, available = available + :qty, "
                    "version = version + :one, updated_at = :now"
                ),
                "ConditionExpression": "reserved >= :qty AND version = :hver",
                "ExpressionAttributeValues": _ddb_item({
                    ":qty": qty,
                    ":one": 1,
                    ":now": now_iso,
                    ":hver": int(hub["version"]),
                }),
            }
        },
        {
            "Update": {
                "TableName": table_name,
                "Key": _ddb_item({"PK": shelter_pk(asn["shelter_id"]), "SK": sku_sk(asn["sku"])}),
                "UpdateExpression": (
                    "SET demand_reserved = demand_reserved - :qty, demand_unmet = demand_unmet + :qty, "
                    "version = version + :one, updated_at = :now"
                ),
                "ConditionExpression": "demand_reserved >= :qty AND version = :sver",
                "ExpressionAttributeValues": _ddb_item({
                    ":qty": qty,
                    ":one": 1,
                    ":now": now_iso,
                    ":sver": int(shelter["version"]),
                }),
            }
        },
        _build_audit_put(
            table_name=table_name,
            event_type="LEASE_EXPIRED",
            actor=actor,
            now_iso=now_iso,
            assignment_id=assignment_id,
            hub_id=asn["hub_id"],
            shelter_id=asn["shelter_id"],
            sku=asn["sku"],
            qty=qty,
            details={"forced_demo": force},
        ),
    ]

    try:
        client.transact_write_items(TransactItems=tx_items)
    except ClientError as exc:
        _raise_for_tx_cancel(exc, "expire_lease", {"assignment_id": assignment_id})

    if force:
        cancel_fn = delete_schedule_fn or delete_lease_schedule
        cancel_fn(asn.get("schedule_name"))

    updated = _get_required_item(tbl, assign_pk(assignment_id), "META", "Assignment")
    return {"expired": True, "assignment": updated}


def update_shelter_demand(
    shelter_id: str,
    new_demand_total: int,
    actor: str = "coordinator",
    sku: str = DEFAULT_SKU,
    table=None,
    ddb_client=None,
) -> dict:
    """Update a shelter's total demand mid-operation (e.g. external NGO fulfilled part of its need)."""
    if not isinstance(new_demand_total, int) or new_demand_total < 0:
        raise ValidationError("new_demand_total must be a non-negative integer")

    tbl = table or get_table()
    client = ddb_client or get_ddb_client()
    table_name = tbl.name if table is not None else get_table_name()

    shelter = _get_required_item(tbl, shelter_pk(shelter_id), sku_sk(sku), "Shelter")
    old_total = int(shelter["demand_total"])
    reserved = int(shelter["demand_reserved"])
    delivered = int(shelter["demand_delivered"])
    new_unmet = new_demand_total - reserved - delivered
    now_iso = utc_now().isoformat()

    tx_items = [
        {
            "Update": {
                "TableName": table_name,
                "Key": _ddb_item({"PK": shelter_pk(shelter_id), "SK": sku_sk(sku)}),
                "UpdateExpression": (
                    "SET demand_total = :ntot, demand_unmet = :nunmet, "
                    "version = version + :one, updated_at = :now"
                ),
                "ConditionExpression": "version = :sver",
                "ExpressionAttributeValues": _ddb_item({
                    ":ntot": new_demand_total,
                    ":nunmet": new_unmet,
                    ":one": 1,
                    ":now": now_iso,
                    ":sver": int(shelter["version"]),
                }),
            }
        },
        _build_audit_put(
            table_name=table_name,
            event_type="SHELTER_DEMAND_CHANGED",
            actor=actor,
            now_iso=now_iso,
            shelter_id=shelter_id,
            sku=sku,
            qty=new_demand_total - old_total,
            details={"old_demand_total": old_total, "new_demand_total": new_demand_total, "new_unmet": new_unmet},
        ),
    ]

    try:
        client.transact_write_items(TransactItems=tx_items)
    except ClientError as exc:
        _raise_for_tx_cancel(exc, "update_shelter_demand", {"shelter_id": shelter_id})

    return _get_required_item(tbl, shelter_pk(shelter_id), sku_sk(sku), "Shelter")


def reroute_split(
    assignment_id: str,
    keep_qty: int,
    target_shelter_id: str,
    actor: str = "coordinator",
    table=None,
    ddb_client=None,
) -> dict:
    """Atomically split or redirect an IN_TRANSIT load to another urgent shelter without returning to hub."""
    if not isinstance(keep_qty, int) or keep_qty < 0:
        raise ValidationError("keep_qty must be a non-negative integer")
    if not target_shelter_id:
        raise ValidationError("target_shelter_id is required")

    tbl = table or get_table()
    client = ddb_client or get_ddb_client()
    table_name = tbl.name if table is not None else get_table_name()

    asn = _get_required_item(tbl, assign_pk(assignment_id), "META", "Assignment")
    if asn["status"] != STATUS_IN_TRANSIT:
        raise ConflictError(f"Only IN_TRANSIT assignments can be rerouted (current: {asn['status']})")
    if target_shelter_id == asn["shelter_id"]:
        raise ValidationError("target_shelter_id must differ from current shelter_id")

    orig_qty = int(asn["qty"])
    if keep_qty >= orig_qty:
        raise ValidationError(f"keep_qty ({keep_qty}) must be strictly less than in-transit qty ({orig_qty})")

    reroute_qty = orig_qty - keep_qty
    sku = asn["sku"]
    old_shelter = _get_required_item(tbl, shelter_pk(asn["shelter_id"]), sku_sk(sku), "Original shelter")
    new_shelter = _get_required_item(tbl, shelter_pk(target_shelter_id), sku_sk(sku), "Target shelter")

    if int(new_shelter["demand_unmet"]) < reroute_qty:
        raise ConflictError(
            f"Target shelter {target_shelter_id} unmet demand ({new_shelter['demand_unmet']}) < reroute qty ({reroute_qty})"
        )

    now_iso = utc_now().isoformat()
    child_id = new_id("ASN")
    parent_new_status = STATUS_IN_TRANSIT if keep_qty > 0 else "REROUTED"

    child_assignment = {
        "PK": assign_pk(child_id),
        "SK": "META",
        "GSI1PK": f"STATUS#{STATUS_IN_TRANSIT}",
        "GSI1SK": f"{now_iso}#{child_id}",
        "entity_type": "ASSIGNMENT",
        "assignment_id": child_id,
        "parent_assignment_id": assignment_id,
        "volunteer_id": asn["volunteer_id"],
        "hub_id": asn["hub_id"],
        "shelter_id": target_shelter_id,
        "sku": sku,
        "qty": reroute_qty,
        "delivered_qty": 0,
        "disputed_qty": 0,
        "status": STATUS_IN_TRANSIT,
        "lease_expires_at": asn["lease_expires_at"],
        "version": 1,
        "created_at": now_iso,
        "updated_at": now_iso,
    }

    tx_items = [
        {
            "Update": {
                "TableName": table_name,
                "Key": _ddb_item({"PK": assign_pk(assignment_id), "SK": "META"}),
                "UpdateExpression": (
                    "SET qty = :keep, #st = :pst, GSI1PK = :gsi1pk, "
                    "version = version + :one, updated_at = :now"
                ),
                "ConditionExpression": "#st = :in_transit AND qty = :orig AND version = :aver",
                "ExpressionAttributeNames": {"#st": "status"},
                "ExpressionAttributeValues": _ddb_item({
                    ":keep": keep_qty,
                    ":pst": parent_new_status,
                    ":gsi1pk": f"STATUS#{parent_new_status}",
                    ":in_transit": STATUS_IN_TRANSIT,
                    ":orig": orig_qty,
                    ":one": 1,
                    ":now": now_iso,
                    ":aver": int(asn["version"]),
                }),
            }
        },
        {
            "Update": {
                "TableName": table_name,
                "Key": _ddb_item({"PK": shelter_pk(asn["shelter_id"]), "SK": sku_sk(sku)}),
                "UpdateExpression": (
                    "SET demand_reserved = demand_reserved - :rqty, demand_unmet = demand_unmet + :rqty, "
                    "version = version + :one, updated_at = :now"
                ),
                "ConditionExpression": "demand_reserved >= :rqty AND version = :osver",
                "ExpressionAttributeValues": _ddb_item({
                    ":rqty": reroute_qty,
                    ":one": 1,
                    ":now": now_iso,
                    ":osver": int(old_shelter["version"]),
                }),
            }
        },
        {
            "Update": {
                "TableName": table_name,
                "Key": _ddb_item({"PK": shelter_pk(target_shelter_id), "SK": sku_sk(sku)}),
                "UpdateExpression": (
                    "SET demand_reserved = demand_reserved + :rqty, demand_unmet = demand_unmet - :rqty, "
                    "version = version + :one, updated_at = :now"
                ),
                "ConditionExpression": "demand_unmet >= :rqty AND version = :nsver",
                "ExpressionAttributeValues": _ddb_item({
                    ":rqty": reroute_qty,
                    ":one": 1,
                    ":now": now_iso,
                    ":nsver": int(new_shelter["version"]),
                }),
            }
        },
        {
            "Put": {
                "TableName": table_name,
                "Item": _ddb_item(child_assignment),
                "ConditionExpression": "attribute_not_exists(PK)",
            }
        },
        _build_audit_put(
            table_name=table_name,
            event_type="MID_ROUTE_REROUTED",
            actor=actor,
            now_iso=now_iso,
            assignment_id=assignment_id,
            hub_id=asn["hub_id"],
            shelter_id=target_shelter_id,
            sku=sku,
            qty=reroute_qty,
            details={
                "original_shelter_id": asn["shelter_id"],
                "keep_qty": keep_qty,
                "rerouted_qty": reroute_qty,
                "child_assignment_id": child_id,
            },
        ),
    ]

    try:
        client.transact_write_items(TransactItems=tx_items)
    except ClientError as exc:
        _raise_for_tx_cancel(exc, "reroute_split", {"assignment_id": assignment_id})

    return {
        "parent_assignment": _get_required_item(tbl, assign_pk(assignment_id), "META", "Assignment"),
        "rerouted_assignment": _get_required_item(tbl, assign_pk(child_id), "META", "Assignment"),
    }


def deliver_assignment(
    assignment_id: str,
    received_qty: int,
    actor: str = "shelter-coordinator",
    table=None,
    ddb_client=None,
) -> dict:
    """Record physical custody handoff at shelter; shortage becomes DISPUTED until reconciled."""
    if not isinstance(received_qty, int) or received_qty < 0:
        raise ValidationError("received_qty must be a non-negative integer")

    tbl = table or get_table()
    client = ddb_client or get_ddb_client()
    table_name = tbl.name if table is not None else get_table_name()

    asn = _get_required_item(tbl, assign_pk(assignment_id), "META", "Assignment")
    if asn["status"] != STATUS_IN_TRANSIT:
        raise ConflictError(f"Only IN_TRANSIT assignments can be delivered (current: {asn['status']})")

    dispatched_qty = int(asn["qty"])
    if received_qty > dispatched_qty:
        raise ValidationError(f"received_qty ({received_qty}) cannot exceed dispatched_qty ({dispatched_qty})")

    disputed_qty = dispatched_qty - received_qty
    new_status = STATUS_DELIVERED if disputed_qty == 0 else STATUS_PARTIAL_DISPUTED
    sku = asn["sku"]

    hub = _get_required_item(tbl, hub_pk(asn["hub_id"]), sku_sk(sku), "Hub")
    shelter = _get_required_item(tbl, shelter_pk(asn["shelter_id"]), sku_sk(sku), "Shelter")
    now_iso = utc_now().isoformat()

    tx_items = [
        {
            "Update": {
                "TableName": table_name,
                "Key": _ddb_item({"PK": assign_pk(assignment_id), "SK": "META"}),
                "UpdateExpression": (
                    "SET #st = :nst, GSI1PK = :gsi1pk, delivered_qty = :rec, disputed_qty = :disp, "
                    "version = version + :one, updated_at = :now"
                ),
                "ConditionExpression": "#st = :in_transit AND version = :aver",
                "ExpressionAttributeNames": {"#st": "status"},
                "ExpressionAttributeValues": _ddb_item({
                    ":nst": new_status,
                    ":gsi1pk": f"STATUS#{new_status}",
                    ":rec": received_qty,
                    ":disp": disputed_qty,
                    ":in_transit": STATUS_IN_TRANSIT,
                    ":one": 1,
                    ":now": now_iso,
                    ":aver": int(asn["version"]),
                }),
            }
        },
        {
            "Update": {
                "TableName": table_name,
                "Key": _ddb_item({"PK": hub_pk(asn["hub_id"]), "SK": sku_sk(sku)}),
                "UpdateExpression": (
                    "SET in_transit = in_transit - :dqty, delivered = delivered + :rec, "
                    "disputed = disputed + :disp, version = version + :one, updated_at = :now"
                ),
                "ConditionExpression": "in_transit >= :dqty AND version = :hver",
                "ExpressionAttributeValues": _ddb_item({
                    ":dqty": dispatched_qty,
                    ":rec": received_qty,
                    ":disp": disputed_qty,
                    ":one": 1,
                    ":now": now_iso,
                    ":hver": int(hub["version"]),
                }),
            }
        },
        {
            "Update": {
                "TableName": table_name,
                "Key": _ddb_item({"PK": shelter_pk(asn["shelter_id"]), "SK": sku_sk(sku)}),
                "UpdateExpression": (
                    "SET demand_reserved = demand_reserved - :dqty, "
                    "demand_delivered = demand_delivered + :rec, "
                    "demand_unmet = demand_unmet + :disp, "
                    "version = version + :one, updated_at = :now"
                ),
                "ConditionExpression": "demand_reserved >= :dqty AND version = :sver",
                "ExpressionAttributeValues": _ddb_item({
                    ":dqty": dispatched_qty,
                    ":rec": received_qty,
                    ":disp": disputed_qty,
                    ":one": 1,
                    ":now": now_iso,
                    ":sver": int(shelter["version"]),
                }),
            }
        },
        _build_audit_put(
            table_name=table_name,
            event_type="DELIVERY_DISPUTED" if disputed_qty > 0 else "DELIVERY_CONFIRMED",
            actor=actor,
            now_iso=now_iso,
            assignment_id=assignment_id,
            hub_id=asn["hub_id"],
            shelter_id=asn["shelter_id"],
            sku=sku,
            qty=received_qty,
            details={"dispatched_qty": dispatched_qty, "received_qty": received_qty, "disputed_qty": disputed_qty},
        ),
    ]

    try:
        client.transact_write_items(TransactItems=tx_items)
    except ClientError as exc:
        _raise_for_tx_cancel(exc, "deliver_assignment", {"assignment_id": assignment_id})

    return _get_required_item(tbl, assign_pk(assignment_id), "META", "Assignment")


def reconcile_dispute(
    assignment_id: str,
    resolution: str,
    recovered_qty: int,
    actor: str = "coordinator",
    table=None,
    ddb_client=None,
) -> dict:
    """Resolve disputed units back to hub available stock or confirmed shelter delivery."""
    if resolution not in ("RETURN_TO_HUB", "CONFIRM_DELIVERED"):
        raise ValidationError("resolution must be RETURN_TO_HUB or CONFIRM_DELIVERED")
    if not isinstance(recovered_qty, int) or recovered_qty <= 0:
        raise ValidationError("recovered_qty must be a positive integer")

    tbl = table or get_table()
    client = ddb_client or get_ddb_client()
    table_name = tbl.name if table is not None else get_table_name()

    asn = _get_required_item(tbl, assign_pk(assignment_id), "META", "Assignment")
    if asn["status"] != STATUS_PARTIAL_DISPUTED:
        raise ConflictError(f"Assignment is not PARTIAL_DISPUTED (current: {asn['status']})")

    cur_disputed = int(asn["disputed_qty"])
    if recovered_qty > cur_disputed:
        raise ValidationError(f"recovered_qty ({recovered_qty}) exceeds disputed_qty ({cur_disputed})")

    rem_disputed = cur_disputed - recovered_qty
    new_status = STATUS_RECONCILED if rem_disputed == 0 else STATUS_PARTIAL_DISPUTED
    sku = asn["sku"]
    hub = _get_required_item(tbl, hub_pk(asn["hub_id"]), sku_sk(sku), "Hub")
    now_iso = utc_now().isoformat()

    if resolution == "RETURN_TO_HUB":
        hub_update_expr = (
            "SET disputed = disputed - :rec, available = available + :rec, "
            "version = version + :one, updated_at = :now"
        )
        assign_deliv_inc = 0
    else:
        hub_update_expr = (
            "SET disputed = disputed - :rec, delivered = delivered + :rec, "
            "version = version + :one, updated_at = :now"
        )
        assign_deliv_inc = recovered_qty

    tx_items = [
        {
            "Update": {
                "TableName": table_name,
                "Key": _ddb_item({"PK": assign_pk(assignment_id), "SK": "META"}),
                "UpdateExpression": (
                    "SET #st = :nst, GSI1PK = :gsi1pk, disputed_qty = :rem, "
                    "delivered_qty = delivered_qty + :dinc, "
                    "version = version + :one, updated_at = :now"
                ),
                "ConditionExpression": "#st = :pdisp AND disputed_qty >= :rec AND version = :aver",
                "ExpressionAttributeNames": {"#st": "status"},
                "ExpressionAttributeValues": _ddb_item({
                    ":nst": new_status,
                    ":gsi1pk": f"STATUS#{new_status}",
                    ":rem": rem_disputed,
                    ":dinc": assign_deliv_inc,
                    ":pdisp": STATUS_PARTIAL_DISPUTED,
                    ":rec": recovered_qty,
                    ":one": 1,
                    ":now": now_iso,
                    ":aver": int(asn["version"]),
                }),
            }
        },
        {
            "Update": {
                "TableName": table_name,
                "Key": _ddb_item({"PK": hub_pk(asn["hub_id"]), "SK": sku_sk(sku)}),
                "UpdateExpression": hub_update_expr,
                "ConditionExpression": "disputed >= :rec AND version = :hver",
                "ExpressionAttributeValues": _ddb_item({
                    ":rec": recovered_qty,
                    ":one": 1,
                    ":now": now_iso,
                    ":hver": int(hub["version"]),
                }),
            }
        },
        _build_audit_put(
            table_name=table_name,
            event_type="DISPUTE_RECONCILED",
            actor=actor,
            now_iso=now_iso,
            assignment_id=assignment_id,
            hub_id=asn["hub_id"],
            shelter_id=asn["shelter_id"],
            sku=sku,
            qty=recovered_qty,
            details={"resolution": resolution, "remaining_disputed": rem_disputed},
        ),
    ]

    if resolution == "CONFIRM_DELIVERED":
        shelter = _get_required_item(tbl, shelter_pk(asn["shelter_id"]), sku_sk(sku), "Shelter")
        tx_items.append(
            {
                "Update": {
                    "TableName": table_name,
                    "Key": _ddb_item({"PK": shelter_pk(asn["shelter_id"]), "SK": sku_sk(sku)}),
                    "UpdateExpression": (
                        "SET demand_delivered = demand_delivered + :rec, demand_unmet = demand_unmet - :rec, "
                        "version = version + :one, updated_at = :now"
                    ),
                    "ConditionExpression": "version = :sver",
                    "ExpressionAttributeValues": _ddb_item({
                        ":rec": recovered_qty,
                        ":one": 1,
                        ":now": now_iso,
                        ":sver": int(shelter["version"]),
                    }),
                }
            }
        )

    try:
        client.transact_write_items(TransactItems=tx_items)
    except ClientError as exc:
        _raise_for_tx_cancel(exc, "reconcile_dispute", {"assignment_id": assignment_id})

    return _get_required_item(tbl, assign_pk(assignment_id), "META", "Assignment")
