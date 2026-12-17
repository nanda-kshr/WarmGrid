"""Seed dataset for Delhi-NCR winter relief hubs and DUSIB-inspired shelter locations.

NOTE: Shelter coordinates/names reflect real Delhi winter shelter zones, while all demand,
inventory, and volunteer counts are explicitly flagged as SIMULATED telemetry.
"""

from .config import DEFAULT_SKU
from .db import get_table, hub_pk, iso_now, query_gsi1, shelter_pk, sku_sk

SEED_VOLUNTEERS = [
    {"volunteer_id": "Aarav", "vehicle": "Bike · Central Delhi"},
    {"volunteer_id": "Priya", "vehicle": "Hatchback · South Delhi"},
    {"volunteer_id": "Kabir", "vehicle": "Scooter · North Delhi"},
    {"volunteer_id": "Meera", "vehicle": "Van · East/Outer Delhi"},
]

SEED_HUBS = [
    {
        "hub_id": "HUB-CENTRAL",
        "name": "ITO / Central Collection Hub",
        "address": "Vikas Marg Depot, ITO, New Delhi 110002",
        "zone": "Central Delhi",
        "lat": 28.6289,
        "lon": 77.2412,
        "total_received": 80,
        "available": 80,
    },
    {
        "hub_id": "HUB-NORTH",
        "name": "Kashmere Gate Relief Depot",
        "address": "Ring Road Gate 3, Kashmere Gate, Delhi 110006",
        "zone": "North Delhi",
        "lat": 28.6675,
        "lon": 77.2282,
        "total_received": 60,
        "available": 60,
    },
    {
        "hub_id": "HUB-SOUTH",
        "name": "AIIMS / Safdarjung Drop Hub",
        "address": "Aurobindo Marg Gate 2, Ansari Nagar, New Delhi 110029",
        "zone": "South Delhi",
        "lat": 28.5672,
        "lon": 77.2100,
        "total_received": 40,
        "available": 40,
    },
]

# Total available across hubs = 180 thermal blankets.
# Total demand across shelters = 260 thermal blankets (deliberate scarcity so optimization matters!).
SEED_SHELTERS = [
    {
        "shelter_id": "SH-NDLS",
        "name": "New Delhi Rly Station Rain Basera",
        "zone": "Central Delhi",
        "lat": 28.6429,
        "lon": 77.2191,
        "urgency": "MEDIUM",
        "demand_total": 40,
        "cold_exposure": False,
        "last_confirmed_minutes_ago": 14,
        "handoff_code": "482910",
    },
    {
        "shelter_id": "SH-KASHMERE",
        "name": "Kashmere Gate Yamuna Pushta Shelter",
        "zone": "North Delhi",
        "lat": 28.6650,
        "lon": 77.2340,
        "urgency": "MEDIUM",
        "demand_total": 35,
        "cold_exposure": False,
        "last_confirmed_minutes_ago": 22,
        "handoff_code": "731504",
    },
    {
        "shelter_id": "SH-AIIMS",
        "name": "AIIMS Subway Night Shelter",
        "zone": "South Delhi",
        "lat": 28.5688,
        "lon": 77.2075,
        "urgency": "MEDIUM",
        "demand_total": 35,
        "cold_exposure": False,
        "last_confirmed_minutes_ago": 9,
        "handoff_code": "195823",
    },
    {
        "shelter_id": "SH-SARAI",
        "name": "Sarai Kale Khan ISBT Shelter",
        "zone": "East/Central Delhi",
        "lat": 28.5892,
        "lon": 77.2591,
        "urgency": "HIGH",
        "demand_total": 30,
        "cold_exposure": True,
        "last_confirmed_minutes_ago": 52,
        "handoff_code": "604218",
    },
    {
        "shelter_id": "SH-ANANDVIHAR",
        "name": "Anand Vihar Terminal Tent Camp",
        "zone": "East Delhi",
        "lat": 28.6469,
        "lon": 77.3160,
        "urgency": "HIGH",
        "demand_total": 30,
        "cold_exposure": True,
        "last_confirmed_minutes_ago": 18,
        "handoff_code": "359147",
    },
    {
        "shelter_id": "SH-BAWANA",
        "name": "Bawana Industrial Labour Shelter",
        "zone": "Outer North-West",
        "lat": 28.7982,
        "lon": 77.0497,
        "urgency": "CRITICAL",
        "demand_total": 35,
        "cold_exposure": True,
        "last_confirmed_minutes_ago": 68,
        "handoff_code": "847291",
    },
    {
        "shelter_id": "SH-OKHLA",
        "name": "Okhla Phase-II Migrant Tent",
        "zone": "South-East Industrial",
        "lat": 28.5355,
        "lon": 77.2732,
        "urgency": "CRITICAL",
        "demand_total": 30,
        "cold_exposure": True,
        "last_confirmed_minutes_ago": 47,
        "handoff_code": "520836",
    },
    {
        "shelter_id": "SH-NARELA",
        "name": "Narela Mandi Night Shelter",
        "zone": "Outer North",
        "lat": 28.8527,
        "lon": 77.0929,
        "urgency": "CRITICAL",
        "demand_total": 25,
        "cold_exposure": True,
        "last_confirmed_minutes_ago": 75,
        "handoff_code": "913640",
    },
]

# Unclaimed open pickup jobs available immediately on Volunteer Screen State A
SEED_OPEN_PICKUPS = [
    {
        "pickup_id": "PKP-OKHLA-20",
        "hub_id": "HUB-SOUTH",
        "hub_name": "AIIMS / Safdarjung Drop Hub",
        "hub_address": "Aurobindo Marg Gate 2, Ansari Nagar, New Delhi 110029",
        "shelter_id": "SH-OKHLA",
        "shelter_name": "Okhla Phase-II Migrant Tent",
        "urgency": "CRITICAL",
        "qty": 20,
    },
    {
        "pickup_id": "PKP-BAWANA-35",
        "hub_id": "HUB-NORTH",
        "hub_name": "Kashmere Gate Relief Depot",
        "hub_address": "Ring Road Gate 3, Kashmere Gate, Delhi 110006",
        "shelter_id": "SH-BAWANA",
        "shelter_name": "Bawana Industrial Labour Shelter",
        "urgency": "CRITICAL",
        "qty": 35,
    },
    {
        "pickup_id": "PKP-SARAI-30",
        "hub_id": "HUB-CENTRAL",
        "hub_name": "ITO / Central Collection Hub",
        "hub_address": "Vikas Marg Depot, ITO, New Delhi 110002",
        "shelter_id": "SH-SARAI",
        "shelter_name": "Sarai Kale Khan ISBT Shelter",
        "urgency": "HIGH",
        "qty": 30,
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
    """Populate simulated Delhi hubs, shelters, open pickups, and initial audit entry."""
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
                    "address": h["address"],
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
                    "cold_exposure": s["cold_exposure"],
                    "last_confirmed_minutes_ago": s["last_confirmed_minutes_ago"],
                    "handoff_code": s["handoff_code"],
                    "version": 1,
                    "is_simulated": True,
                    "data_source_note": "Simulated demand on Delhi DUSIB shelter coordinates",
                    "updated_at": now,
                }
            )

        for p in SEED_OPEN_PICKUPS:
            batch.put_item(
                Item={
                    "PK": f"PICKUP#{p['pickup_id']}",
                    "SK": "OPEN",
                    "GSI1PK": "ENTITY#OPEN_PICKUP",
                    "GSI1SK": f"URGENCY#{p['urgency']}#{p['pickup_id']}",
                    "entity_type": "OPEN_PICKUP",
                    "pickup_id": p["pickup_id"],
                    "hub_id": p["hub_id"],
                    "hub_name": p["hub_name"],
                    "hub_address": p["hub_address"],
                    "shelter_id": p["shelter_id"],
                    "shelter_name": p["shelter_name"],
                    "urgency": p["urgency"],
                    "qty": p["qty"],
                    "sku": sku,
                    "status": "OPEN",
                    "created_at": now,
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
                "result": "COMMITTED",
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
