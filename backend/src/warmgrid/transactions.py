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
    new_short_assignment_id,
    new_txn_id,
    query_gsi1,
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
    result: str = "COMMITTED",
    txn_id: str | None = None,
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
        "txn_id": txn_id or new_txn_id(),
        "event_type": event_type,
        "result": result,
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


def _record_rejected_audit(
    table,
    event_type: str,
    actor: str,
    hub_id: str,
    shelter_id: str,
    qty: int,
    reason: str,
    sku: str = DEFAULT_SKU,
) -> None:
    """Persist a rejected attempt in AUDIT#GLOBAL so the Ops proof panel highlights it in red."""
    now_iso = utc_now().isoformat()
    event_id = new_id("EVT")
    table.put_item(
        Item={
            "PK": "AUDIT#GLOBAL",
            "SK": f"{now_iso}#{event_id}",
            "GSI1PK": "AUDIT#SYSTEM",
            "GSI1SK": f"{now_iso}#{event_id}",
            "entity_type": "AUDIT",
            "event_id": event_id,
            "txn_id": new_txn_id(),
            "event_type": event_type,
            "result": "REJECTED",
            "actor": actor,
            "hub_id": hub_id,
            "shelter_id": shelter_id,
            "sku": sku,
            "qty": qty,
            "details": {"reason": reason},
            "created_at": now_iso,
        }
    )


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
    pickup_id: str | None = None,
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
        msg = f"Insufficient available stock at {hub_id}: requested {qty}, available {hub['available']}"
        _record_rejected_audit(tbl, "CLAIM_REJECTED", volunteer_id, hub_id, shelter_id, qty, msg, sku)
        raise ConflictError(
            msg,
            details={"hub_id": hub_id, "available": hub["available"], "requested": qty},
        )
    if int(shelter["demand_unmet"]) < qty:
        msg = f"Requested qty {qty} exceeds shelter {shelter_id} unmet demand {shelter['demand_unmet']}"
        _record_rejected_audit(tbl, "CLAIM_REJECTED", volunteer_id, hub_id, shelter_id, qty, msg, sku)
        raise ConflictError(
            msg,
            details={"shelter_id": shelter_id, "demand_unmet": shelter["demand_unmet"], "requested": qty},
        )

    now_dt = utc_now()
    now_iso = now_dt.isoformat()
    ttl_sec = int(lease_seconds) if lease_seconds is not None else get_default_lease_seconds()
    if ttl_sec <= 0:
        raise ValidationError("lease_seconds must be positive")
    lease_expires_at = (now_dt + timedelta(seconds=ttl_sec)).isoformat()

    assignment_id = new_short_assignment_id()
    txn_id = new_txn_id()
    sched_name = f"warmgrid-lease-{assignment_id}"
    handoff_code = str(shelter.get("handoff_code") or "123456")
    kit_summary = (
        f"{qty} wool 2 kg + {qty} tarpaulins"
        if shelter.get("exposure") == "Open air"
        else f"{qty} wool 2 kg + {qty} ground mats"
    )
    assignment_item = {
        "PK": assign_pk(assignment_id),
        "SK": "META",
        "GSI1PK": f"STATUS#{STATUS_RESERVED}",
        "GSI1SK": f"{now_iso}#{assignment_id}",
        "entity_type": "ASSIGNMENT",
        "assignment_id": assignment_id,
        "txn_id": txn_id,
        "volunteer_id": volunteer_id,
        "hub_id": hub_id,
        "hub_name": hub.get("name", hub_id),
        "hub_address": hub.get("address", hub.get("zone", "Delhi Depot")),
        "shelter_id": shelter_id,
        "shelter_name": shelter.get("name", shelter_id),
        "kit_summary": kit_summary,
        "handoff_code": handoff_code,
        "reroute_ack": True,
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
            _record_rejected_audit(
                tbl,
                "CLAIM_REJECTED",
                volunteer_id,
                hub_id,
                shelter_id,
                qty,
                "ConditionalCheckFailed — TransactionCanceledException",
                sku,
            )
        _raise_for_tx_cancel(exc, "claim_stock", {"hub_id": hub_id, "shelter_id": shelter_id, "qty": qty})

    if pickup_id:
        tbl.delete_item(Key={"PK": f"PICKUP#{pickup_id}", "SK": "OPEN"})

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
    urgency: str | None = None,
    cold_exposure: bool | None = None,
    sku: str = DEFAULT_SKU,
    table=None,
    ddb_client=None,
) -> dict:
    """Update a shelter's total demand, urgency, and cold exposure mid-operation."""
    if not isinstance(new_demand_total, int) or new_demand_total < 0:
        raise ValidationError("new_demand_total must be a non-negative integer")
    if urgency is not None and urgency not in ("CRITICAL", "HIGH", "MEDIUM"):
        raise ValidationError("urgency must be CRITICAL, HIGH, or MEDIUM")

    tbl = table or get_table()
    client = ddb_client or get_ddb_client()
    table_name = tbl.name if table is not None else get_table_name()

    shelter = _get_required_item(tbl, shelter_pk(shelter_id), sku_sk(sku), "Shelter")
    old_total = int(shelter["demand_total"])
    reserved = int(shelter["demand_reserved"])
    delivered = int(shelter["demand_delivered"])
    new_unmet = new_demand_total - reserved - delivered
    next_urgency = urgency or shelter.get("urgency", "MEDIUM")
    next_cold = bool(cold_exposure) if cold_exposure is not None else bool(shelter.get("cold_exposure", False))
    now_iso = utc_now().isoformat()

    tx_items = [
        {
            "Update": {
                "TableName": table_name,
                "Key": _ddb_item({"PK": shelter_pk(shelter_id), "SK": sku_sk(sku)}),
                "UpdateExpression": (
                    "SET demand_total = :ntot, demand_unmet = :nunmet, urgency = :urg, "
                    "GSI1SK = :gsi1sk, cold_exposure = :cold, last_confirmed_minutes_ago = :zero, "
                    "version = version + :one, updated_at = :now"
                ),
                "ConditionExpression": "version = :sver",
                "ExpressionAttributeValues": _ddb_item({
                    ":ntot": new_demand_total,
                    ":nunmet": new_unmet,
                    ":urg": next_urgency,
                    ":gsi1sk": f"URGENCY#{next_urgency}#{shelter_pk(shelter_id)}",
                    ":cold": next_cold,
                    ":zero": 0,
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
            details={
                "old_demand_total": old_total,
                "new_demand_total": new_demand_total,
                "new_unmet": new_unmet,
                "urgency": next_urgency,
                "cold_exposure": next_cold,
            },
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
    child_id = new_short_assignment_id()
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
        "hub_name": asn.get("hub_name", asn["hub_id"]),
        "hub_address": asn.get("hub_address", ""),
        "shelter_id": target_shelter_id,
        "shelter_name": new_shelter.get("name", target_shelter_id),
        "handoff_code": str(new_shelter.get("handoff_code") or "123456"),
        "reroute_ack": False,
        "reroute_note": (
            f"Rerouted mid-route: {keep_qty} to {old_shelter.get('name', asn['shelter_id'])}, "
            f"{reroute_qty} to {new_shelter.get('name', target_shelter_id)}"
        ),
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


def verify_delivery(
    assignment_id: str,
    code: str,
    received_qty: int,
    actor: str = "shelter-manager",
    table=None,
    ddb_client=None,
) -> dict:
    """Confirm custody handoff using the shelter's 6-digit verification code."""
    tbl = table or get_table()
    asn = _get_required_item(tbl, assign_pk(assignment_id), "META", "Assignment")
    expected = str(asn.get("handoff_code", "")).strip()
    provided = str(code or "").strip()
    if not provided or len(provided) != 6 or provided != expected:
        raise ValidationError("Invalid 6-digit handoff verification code")
    return deliver_assignment(
        assignment_id=assignment_id,
        received_qty=received_qty,
        actor=actor,
        table=tbl,
        ddb_client=ddb_client,
    )


def acknowledge_reroute(assignment_id: str, actor: str = "volunteer", table=None) -> dict:
    """Mark a mid-route reroute notification as acknowledged by the volunteer."""
    tbl = table or get_table()
    asn = _get_required_item(tbl, assign_pk(assignment_id), "META", "Assignment")
    now_iso = utc_now().isoformat()
    tbl.update_item(
        Key={"PK": assign_pk(assignment_id), "SK": "META"},
        UpdateExpression="SET reroute_ack = :t, updated_at = :now",
        ExpressionAttributeValues={":t": True, ":now": now_iso},
    )
    return {**asn, "reroute_ack": True, "updated_at": now_iso}


def save_approved_plan(allocations: list[dict], actor: str = "coordinator", table=None) -> list[dict]:
    """Publish coordinator-approved Min-Cost-Flow allocations as open volunteer pickups."""
    tbl = table or get_table()
    now_iso = utc_now().isoformat()
    created: list[dict] = []

    with tbl.batch_writer() as batch:
        for alloc in allocations:
            pid = new_id("PKP")
            hub = _get_required_item(tbl, hub_pk(alloc["hub_id"]), sku_sk(), "Hub")
            item = {
                "PK": f"PICKUP#{pid}",
                "SK": "OPEN",
                "GSI1PK": "ENTITY#OPEN_PICKUP",
                "GSI1SK": f"URGENCY#{alloc['urgency']}#{pid}",
                "entity_type": "OPEN_PICKUP",
                "pickup_id": pid,
                "hub_id": alloc["hub_id"],
                "hub_name": alloc.get("hub_name", hub["name"]),
                "hub_address": hub.get("address", hub["zone"]),
                "shelter_id": alloc["shelter_id"],
                "shelter_name": alloc["shelter_name"],
                "urgency": alloc["urgency"],
                "qty": int(alloc["qty"]),
                "sku": DEFAULT_SKU,
                "status": "OPEN",
                "created_at": now_iso,
            }
            batch.put_item(Item=item)
            created.append(item)

        batch.put_item(
            Item={
                "PK": "AUDIT#GLOBAL",
                "SK": f"{now_iso}#PLAN",
                "GSI1PK": "AUDIT#SYSTEM",
                "GSI1SK": now_iso,
                "entity_type": "AUDIT",
                "event_type": "PLAN_APPROVED",
                "result": "COMMITTED",
                "actor": actor,
                "sku": DEFAULT_SKU,
                "qty": sum(int(a["qty"]) for a in allocations),
                "details": {"pickups_created": len(created)},
                "created_at": now_iso,
            }
        )
    return created


def override_allocation(
    hub_id: str,
    shelter_id: str,
    qty: int,
    reason: str,
    volunteer_id: str = "Coordinator-Dispatch",
    actor: str = "coordinator",
    table=None,
    ddb_client=None,
) -> dict:
    """Coordinator manual override requiring an explicit audit reason."""
    clean_reason = (reason or "").strip()
    if len(clean_reason) < 3:
        raise ValidationError("Override requires a written reason (at least 3 characters)")

    tbl = table or get_table()
    res = claim_stock(
        hub_id=hub_id,
        shelter_id=shelter_id,
        qty=qty,
        volunteer_id=volunteer_id,
        table=tbl,
        ddb_client=ddb_client,
    )
    now_iso = utc_now().isoformat()
    event_id = new_id("EVT")
    tbl.put_item(
        Item={
            "PK": "AUDIT#GLOBAL",
            "SK": f"{now_iso}#{event_id}",
            "GSI1PK": "AUDIT#SYSTEM",
            "GSI1SK": f"{now_iso}#{event_id}",
            "entity_type": "AUDIT",
            "event_id": event_id,
            "event_type": "COORDINATOR_OVERRIDE",
            "result": "COMMITTED",
            "actor": actor,
            "assignment_id": res["assignment"]["assignment_id"],
            "hub_id": hub_id,
            "shelter_id": shelter_id,
            "sku": DEFAULT_SKU,
            "qty": qty,
            "details": {"reason": clean_reason},
            "created_at": now_iso,
        }
    )
    return res


def simulate_weather_trigger(
    trigger: str,
    actor: str = "weather-engine",
    table=None,
) -> dict:
    """Apply a simulated weather trigger (HEAVY_RAIN, COLD_WAVE, FOG_ALERT) to zones & weather state."""
    from .db import query_gsi1 as _qgsi1

    tbl = table or get_table()
    now_iso = utc_now().isoformat()
    resp = tbl.get_item(Key={"PK": "WEATHER#CURRENT", "SK": "STATE"})
    weather = from_ddb(resp.get("Item")) if resp.get("Item") else {
        "PK": "WEATHER#CURRENT",
        "SK": "STATE",
        "GSI1PK": "ENTITY#WEATHER",
        "GSI1SK": "CURRENT",
        "entity_type": "WEATHER",
        "min_temp_c": "6.4",
        "rainfall_24h_mm": "0.0",
        "alert": "Cold Day Alert",
        "mode": "REPLAY",
        "thin_blanket_blocked": True,
        "triggers": [],
    }

    shelters = _qgsi1("ENTITY#SHELTER", table=tbl)
    triggers_list = list(weather.get("triggers") or [])
    ts_label = utc_now().strftime("%d %b %H:%M UTC")

    if trigger == "HEAVY_RAIN":
        weather["rainfall_24h_mm"] = "18.4"
        weather["alert"] = "Rain + Wet Bedding Reset"
        weather["mode"] = "REPLAY"
        cleared = 0
        for s in shelters:
            if int(s.get("cooldown_hours", 0)) > 0 or not s.get("cold_exposure"):
                cleared += 1
            tbl.update_item(
                Key={"PK": shelter_pk(s["shelter_id"]), "SK": sku_sk(s.get("sku", DEFAULT_SKU))},
                UpdateExpression="SET cooldown_hours = :z, cold_exposure = :t, zone_factor = :zf, updated_at = :now",
                ExpressionAttributeValues={
                    ":z": 0,
                    ":t": True,
                    ":zf": "1.35" if s.get("exposure") == "Open air" else "1.20",
                    ":now": now_iso,
                },
            )
        triggers_list.insert(0, {
            "code": "RAIN_DAMAGE_RESET",
            "timestamp": ts_label,
            "impact": f"Cleared cooldown in {cleared} sites; tarpaulin kit priority ×2 across open-air camps.",
        })
        evt_type = "RAIN_DAMAGE_RESET"
    elif trigger == "COLD_WAVE":
        weather["min_temp_c"] = "4.2"
        weather["alert"] = "Severe Cold Wave (< 5 °C)"
        weather["mode"] = "REPLAY"
        weather["thin_blanket_blocked"] = True
        triggers_list.insert(0, {
            "code": "PRE_SURGE_48H",
            "timestamp": ts_label,
            "impact": "Temp dropped to 4.2 °C: thin blankets (<1 kg) blocked; wool 2 kg + ground mats enforced.",
        })
        evt_type = "PRE_SURGE_48H"
    elif trigger == "FOG_ALERT":
        weather["alert"] = "Dense Fog · Rail Corridor Surge"
        weather["mode"] = "REPLAY"
        for s in shelters:
            if s.get("node_type") == "Rail corridor":
                tbl.update_item(
                    Key={"PK": shelter_pk(s["shelter_id"]), "SK": sku_sk(s.get("sku", DEFAULT_SKU))},
                    UpdateExpression="SET zone_factor = :zf, urgency = :u, GSI1SK = :gsk, updated_at = :now",
                    ExpressionAttributeValues={
                        ":zf": "1.35",
                        ":u": "CRITICAL",
                        ":gsk": f"URGENCY#CRITICAL#{shelter_pk(s['shelter_id'])}",
                        ":now": now_iso,
                    },
                )
        triggers_list.insert(0, {
            "code": "FOG_RAIL_SURGE",
            "timestamp": ts_label,
            "impact": "Rail corridor sites promoted to CRITICAL (1.35× zone factor) due to overnight train delays.",
        })
        evt_type = "FOG_RAIL_SURGE"
    else:
        raise ValidationError("trigger must be HEAVY_RAIN, COLD_WAVE, or FOG_ALERT")

    weather["triggers"] = triggers_list[:8]
    weather["updated_at"] = now_iso
    tbl.put_item(Item=weather)

    event_id = new_id("EVT")
    tbl.put_item(
        Item={
            "PK": "AUDIT#GLOBAL",
            "SK": f"{now_iso}#{event_id}",
            "GSI1PK": "AUDIT#SYSTEM",
            "GSI1SK": f"{now_iso}#{event_id}",
            "entity_type": "AUDIT",
            "event_id": event_id,
            "txn_id": new_txn_id(),
            "event_type": evt_type,
            "result": "COMMITTED",
            "actor": actor,
            "sku": DEFAULT_SKU,
            "qty": len(shelters),
            "details": {"trigger": trigger, "alert": weather["alert"]},
            "created_at": now_iso,
        }
    )
    return weather
