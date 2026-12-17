"""Seed dataset for Delhi-NCR winter relief hubs and DUSIB-inspired shelter locations.

NOTE: Shelter coordinates/names reflect real Delhi winter shelter zones, while all demand,
inventory, and volunteer counts are explicitly flagged as SIMULATED telemetry.
"""

from .config import DEFAULT_SKU
from .db import get_table, hub_pk, iso_now, query_gsi1, shelter_pk, sku_sk

SEED_HUBS = [
    {
        "hub_id": "HUB-CENTRAL",
        "name": "ITO / Central Collection Hub",
        "zone": "Central Delhi",
        "lat": 28.6289,
        "lon": 77.2412,
        "total_received": 80,
        "available": 80,
    },
    {
        "hub_id": "HUB-NORTH",
        "name": "Kashmere Gate Relief Depot",
        "zone": "North Delhi",
        "lat": 28.6675,
        "lon": 77.2282,
        "total_received": 60,
        "available": 60,
    },
    {
        "hub_id": "HUB-SOUTH",
        "name": "AIIMS / Safdarjung Drop Hub",
        "zone": "South Delhi",
        "lat": 28.5672,
        "lon": 77.2100,
        "total_received": 40,
        "available": 40,
    },
]

# Total available across hubs = 180 thermal blankets.
# Total demand across shelters = 260 thermal blankets (deliberate scarcity so optimization matters!).
# High-visibility central shelters are close to hubs with MEDIUM urgency; outer industrial/riverbed
# shelters are farther away with CRITICAL urgency — exposing nearest-first starvation.
SEED_SHELTERS = [
    {
        "shelter_id": "SH-NDLS",
        "name": "New Delhi Rly Station Rain Basera",
        "zone": "Central Delhi",
        "lat": 28.6429,
        "lon": 77.2191,
        "urgency": "MEDIUM",
        "demand_total": 40,
    },
    {
        "shelter_id": "SH-KASHMERE",
        "name": "Kashmere Gate Yamuna Pushta Shelter",
        "zone": "North Delhi",
        "lat": 28.6650,
        "lon": 77.2340,
        "urgency": "MEDIUM",
        "demand_total": 35,
    },
    {
        "shelter_id": "SH-AIIMS",
        "name": "AIIMS Subway Night Shelter",
        "zone": "South Delhi",
        "lat": 28.5688,
        "lon": 77.2075,
        "urgency": "MEDIUM",
        "demand_total": 35,
    },
    {
        "shelter_id": "SH-SARAI",
        "name": "Sarai Kale Khan ISBT Shelter",
        "zone": "East/Central Delhi",
        "lat": 28.5892,
        "lon": 77.2591,
        "urgency": "HIGH",
        "demand_total": 30,
    },
    {
        "shelter_id": "SH-ANANDVIHAR",
        "name": "Anand Vihar Terminal Tent Camp",
        "zone": "East Delhi",
        "lat": 28.6469,
        "lon": 77.3160,
        "urgency": "HIGH",
        "demand_total": 30,
    },
    {
        "shelter_id": "SH-BAWANA",
        "name": "Bawana Industrial Labour Shelter",
        "zone": "Outer North-West",
        "lat": 28.7982,
        "lon": 77.0497,
        "urgency": "CRITICAL",
        "demand_total": 35,
    },
    {
        "shelter_id": "SH-OKHLA",
        "name": "Okhla Phase-II Migrant Tent",
        "zone": "South-East Industrial",
        "lat": 28.5355,
        "lon": 77.2732,
        "urgency": "CRITICAL",
        "demand_total": 30,
    },
    {
        "shelter_id": "SH-NARELA",
        "name": "Narela Mandi Night Shelter",
        "zone": "Outer North",
        "lat": 28.8527,
        "lon": 77.0929,
        "urgency": "CRITICAL",
        "demand_total": 25,
    },
]


def clear_all_items(table=None) -> int:
    """Delete all existing items in the table so seed/reset starts clean."""
    tbl = table or get_table()
    deleted = 0
    scan_kwargs: dict = {"ProjectionExpression": "PK, SK"}
    while True:
        resp = tbl.scan(**scan_kwargs)
        items = resp.get("Items", [])
        if items:
            with tbl.batch_writer() as batch:
                for item in items:
                    batch.delete_item(Key={"PK": item["PK"], "SK": item["SK"]})
                    deleted += 1
        last_key = resp.get("LastEvaluatedKey")
        if not last_key:
            break
        scan_kwargs["ExclusiveStartKey"] = last_key
    return deleted


def seed_database(table=None, reset: bool = True, sku: str = DEFAULT_SKU) -> dict:
    """Populate simulated Delhi hubs, shelters, and initial audit entry."""
    tbl = table or get_table()
    if reset:
        clear_all_items(tbl)

    existing_hubs = query_gsi1("ENTITY#HUB", table=tbl)
    if existing_hubs and not reset:
        return {"seeded": False, "reason": "already_populated", "hub_count": len(existing_hubs)}

    now = iso_now()
    with tbl.batch_writer() as batch:
        for h in SEED_HUBS:
            batch.put_item(
                Item={
                    "PK": hub_pk(h["hub_id"]),
                    "SK": sku_sk(sku),
                    "GSI1PK": "ENTITY#HUB",
                    "GSI1SK": f"{hub_pk(h['hub_id'])}#{sku_sk(sku)}",
                    "entity_type": "HUB",
                    "hub_id": h["hub_id"],
                    "sku": sku,
                    "name": h["name"],
                    "zone": h["zone"],
                    "lat": str(h["lat"]),
                    "lon": str(h["lon"]),
                    "total_received": h["total_received"],
                    "available": h["available"],
                    "reserved": 0,
                    "in_transit": 0,
                    "delivered": 0,
                    "disputed": 0,
                    "version": 1,
                    "is_simulated": True,
                    "updated_at": now,
                }
            )

        for s in SEED_SHELTERS:
            batch.put_item(
                Item={
                    "PK": shelter_pk(s["shelter_id"]),
                    "SK": sku_sk(sku),
                    "GSI1PK": "ENTITY#SHELTER",
                    "GSI1SK": f"URGENCY#{s['urgency']}#{shelter_pk(s['shelter_id'])}",
                    "entity_type": "SHELTER",
                    "shelter_id": s["shelter_id"],
                    "sku": sku,
                    "name": s["name"],
                    "zone": s["zone"],
                    "lat": str(s["lat"]),
                    "lon": str(s["lon"]),
                    "urgency": s["urgency"],
                    "demand_total": s["demand_total"],
                    "demand_reserved": 0,
                    "demand_delivered": 0,
                    "demand_unmet": s["demand_total"],
                    "version": 1,
                    "is_simulated": True,
                    "data_source_note": "Simulated demand on Delhi DUSIB shelter coordinates",
                    "updated_at": now,
                }
            )

        batch.put_item(
            Item={
                "PK": "AUDIT#GLOBAL",
                "SK": f"{now}#SEED",
                "GSI1PK": "AUDIT#SEED",
                "GSI1SK": now,
                "entity_type": "AUDIT",
                "event_type": "SEED_RESET" if reset else "SEED_INIT",
                "actor": "system",
                "sku": sku,
                "qty": sum(h["total_received"] for h in SEED_HUBS),
                "details": {
                    "hubs": len(SEED_HUBS),
                    "shelters": len(SEED_SHELTERS),
                    "total_stock": sum(h["total_received"] for h in SEED_HUBS),
                    "total_demand": sum(s["demand_total"] for s in SEED_SHELTERS),
                    "simulated": True,
                },
                "created_at": now,
            }
        )

    return {
        "seeded": True,
        "hubs": len(SEED_HUBS),
        "shelters": len(SEED_SHELTERS),
        "total_stock": sum(h["total_received"] for h in SEED_HUBS),
        "total_demand": sum(s["demand_total"] for s in SEED_SHELTERS),
    }
