"""Seed dataset for Delhi-NCR winter relief depots, DUSIB sites, weather state, and open pickups.

NOTE: Site coordinates/names reflect DUSIB shelter metadata (snapshot 16 Dec) and key transit/hospital
corridors, while all demand, stock, and volunteer telemetry are explicitly flagged SIMULATED.
"""

from .config import DEFAULT_SKU
from .db import get_table, hub_pk, iso_now, query_gsi1, shelter_pk, sku_sk

SEED_VOLUNTEERS = [
    {"volunteer_id": "Meera", "vehicle": "Van · North/Central"},
    {"volunteer_id": "Aarav", "vehicle": "Bike · Outer North"},
    {"volunteer_id": "Priya", "vehicle": "Hatchback · South Delhi"},
    {"volunteer_id": "Kabir", "vehicle": "Scooter · East Corridor"},
]

SEED_WEATHER = {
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
    "triggers": [
        {
            "code": "PRE_SURGE_48H",
            "timestamp": "17 Dec 06:00 IST",
            "impact": "Minimum temp forecast 6.4 °C (< 8 °C): thin charity blankets blocked alone; wool 2 kg + mat required.",
        }
    ],
}

SEED_HUBS = [
    {
        "hub_id": "DEPOT-KB",
        "name": "Depot Karol Bagh",
        "address": "Ajmal Khan Rd Gate 1, Karol Bagh, New Delhi 110005",
        "zone": "Central Delhi",
        "lat": 28.6519,
        "lon": 77.1905,
        "total_received": 80,
        "available": 80,
    },
    {
        "hub_id": "DEPOT-KG",
        "name": "Depot Kashmere Gate",
        "address": "Ring Road Gate 3, Kashmere Gate, Delhi 110006",
        "zone": "North Delhi",
        "lat": 28.6675,
        "lon": 77.2282,
        "total_received": 60,
        "available": 60,
    },
    {
        "hub_id": "DEPOT-AIIMS",
        "name": "Depot AIIMS South",
        "address": "Aurobindo Marg Gate 2, Ansari Nagar, New Delhi 110029",
        "zone": "South Delhi",
        "lat": 28.5672,
        "lon": 77.2100,
        "total_received": 40,
        "available": 40,
    },
]

# Total stock across depots = 180 warmth units. Total site need = 260 units (deliberate scarcity).
SEED_SHELTERS = [
    {
        "shelter_id": "SH-SARAI",
        "name": "Sarai Pipal Thala",
        "zone": "Outer North",
        "node_type": "Shelter",
        "exposure": "Tent",
        "lat": 28.7242,
        "lon": 77.1631,
        "urgency": "CRITICAL",
        "demand_total": 40,
        "cold_exposure": True,
        "last_confirmed_minutes_ago": 62,
        "cooldown_hours": 0,
        "zone_factor": "1.25",
        "last_drop_summary": "Meera · 20 units · 48h ago",
        "handoff_code": "847291",
    },
    {
        "shelter_id": "SH-BAWANA",
        "name": "Bawana Industrial Camp",
        "zone": "Outer North-West",
        "node_type": "Shelter",
        "exposure": "Open air",
        "lat": 28.7982,
        "lon": 77.0497,
        "urgency": "CRITICAL",
        "demand_total": 35,
        "cold_exposure": True,
        "last_confirmed_minutes_ago": 74,
        "cooldown_hours": 0,
        "zone_factor": "1.30",
        "last_drop_summary": "Aarav · 15 units · 54h ago",
        "handoff_code": "604218",
    },
    {
        "shelter_id": "SH-OKHLA",
        "name": "Okhla Phase-II Tent",
        "zone": "South-East Industrial",
        "node_type": "Shelter",
        "exposure": "Open air",
        "lat": 28.5355,
        "lon": 77.2732,
        "urgency": "CRITICAL",
        "demand_total": 30,
        "cold_exposure": True,
        "last_confirmed_minutes_ago": 49,
        "cooldown_hours": 0,
        "zone_factor": "1.20",
        "last_drop_summary": "Priya · 25 units · 50h ago",
        "handoff_code": "520836",
    },
    {
        "shelter_id": "SH-NDLS",
        "name": "New Delhi Rly Corridor",
        "zone": "Central Rail",
        "node_type": "Rail corridor",
        "exposure": "Open air",
        "lat": 28.6429,
        "lon": 77.2191,
        "urgency": "HIGH",
        "demand_total": 35,
        "cold_exposure": True,
        "last_confirmed_minutes_ago": 18,
        "cooldown_hours": 0,
        "zone_factor": "1.15",
        "last_drop_summary": "Kabir · 20 units · 36h ago",
        "handoff_code": "482910",
    },
    {
        "shelter_id": "SH-ANANDVIHAR",
        "name": "Anand Vihar Terminal",
        "zone": "East Rail",
        "node_type": "Rail corridor",
        "exposure": "Tent",
        "lat": 28.6469,
        "lon": 77.3160,
        "urgency": "HIGH",
        "demand_total": 30,
        "cold_exposure": True,
        "last_confirmed_minutes_ago": 24,
        "cooldown_hours": 0,
        "zone_factor": "1.10",
        "last_drop_summary": "Kabir · 25 units · 40h ago",
        "handoff_code": "359147",
    },
    {
        "shelter_id": "SH-AIIMS",
        "name": "AIIMS Gate Subway",
        "zone": "South Hospital Edge",
        "node_type": "Hospital edge",
        "exposure": "Subway",
        "lat": 28.5688,
        "lon": 77.2075,
        "urgency": "MEDIUM",
        "demand_total": 35,
        "cold_exposure": False,
        "last_confirmed_minutes_ago": 11,
        "cooldown_hours": 41,
        "zone_factor": "0.65",
        "last_drop_summary": "Priya · 30 units · 7h ago (cooling 41h)",
        "handoff_code": "195823",
    },
    {
        "shelter_id": "SH-KASHMERE",
        "name": "Kashmere Gate Pushta",
        "zone": "North Riverbed",
        "node_type": "Shelter",
        "exposure": "Tent",
        "lat": 28.6650,
        "lon": 77.2340,
        "urgency": "MEDIUM",
        "demand_total": 30,
        "cold_exposure": False,
        "last_confirmed_minutes_ago": 15,
        "cooldown_hours": 18,
        "zone_factor": "0.80",
        "last_drop_summary": "Meera · 25 units · 30h ago (cooling 18h)",
        "handoff_code": "731504",
    },
    {
        "shelter_id": "SH-NARELA",
        "name": "Narela Mandi Shelter",
        "zone": "Outer North",
        "node_type": "Shelter",
        "exposure": "Open air",
        "lat": 28.8527,
        "lon": 77.0929,
        "urgency": "CRITICAL",
        "demand_total": 25,
        "cold_exposure": True,
        "last_confirmed_minutes_ago": 68,
        "cooldown_hours": 0,
        "zone_factor": "1.25",
        "last_drop_summary": "Aarav · 10 units · 60h ago",
        "handoff_code": "913640",
    },
]

SEED_OPEN_PICKUPS = [
    {
        "pickup_id": "PKP-OKHLA-20",
        "hub_id": "DEPOT-AIIMS",
        "hub_name": "Depot AIIMS South",
        "hub_address": "Aurobindo Marg Gate 2, Ansari Nagar, New Delhi 110029",
        "shelter_id": "SH-OKHLA",
        "shelter_name": "Okhla Phase-II Tent",
        "urgency": "CRITICAL",
        "qty": 20,
        "distance_km": 7.1,
        "kit_summary": "20 wool 2 kg + 20 ground mats",
    },
    {
        "pickup_id": "PKP-BAWANA-35",
        "hub_id": "DEPOT-KG",
        "hub_name": "Depot Kashmere Gate",
        "hub_address": "Ring Road Gate 3, Kashmere Gate, Delhi 110006",
        "shelter_id": "SH-BAWANA",
        "shelter_name": "Bawana Industrial Camp",
        "urgency": "CRITICAL",
        "qty": 35,
        "distance_km": 22.7,
        "kit_summary": "35 wool 2 kg + 35 ground mats",
    },
    {
        "pickup_id": "PKP-SARAI-30",
        "hub_id": "DEPOT-KB",
        "hub_name": "Depot Karol Bagh",
        "hub_address": "Ajmal Khan Rd Gate 1, Karol Bagh, New Delhi 110005",
        "shelter_id": "SH-SARAI",
        "shelter_name": "Sarai Pipal Thala",
        "urgency": "CRITICAL",
        "qty": 30,
        "distance_km": 8.5,
        "kit_summary": "30 wool 2 kg + 30 ground mats",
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
    """Populate Delhi depots, DUSIB-based sites, weather state, open pickups, and initial audit."""
    tbl = table or get_table()
    if reset:
        clear_all_items(tbl)

    existing_hubs = query_gsi1("ENTITY#HUB", table=tbl)
    if existing_hubs and not reset:
        return {"seeded": False, "reason": "already_populated", "hub_count": len(existing_hubs)}

    now = iso_now()
    with tbl.batch_writer() as batch:
        batch.put_item(Item={**SEED_WEATHER, "updated_at": now})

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
                    "node_type": s["node_type"],
                    "exposure": s["exposure"],
                    "lat": str(s["lat"]),
                    "lon": str(s["lon"]),
                    "urgency": s["urgency"],
                    "demand_total": s["demand_total"],
                    "demand_reserved": 0,
                    "demand_delivered": 0,
                    "demand_unmet": s["demand_total"],
                    "cold_exposure": s["cold_exposure"],
                    "last_confirmed_minutes_ago": s["last_confirmed_minutes_ago"],
                    "cooldown_hours": s["cooldown_hours"],
                    "zone_factor": s["zone_factor"],
                    "last_drop_summary": s["last_drop_summary"],
                    "handoff_code": s["handoff_code"],
                    "version": 1,
                    "is_simulated": True,
                    "data_source_note": "DUSIB shelter metadata (snapshot 16 Dec); simulated demand",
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
                    "distance_km": str(p["distance_km"]),
                    "kit_summary": p["kit_summary"],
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
                "txn_id": "seed00",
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
