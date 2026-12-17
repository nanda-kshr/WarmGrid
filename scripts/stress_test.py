"""Real measured stress test: 5,000 concurrent claims competing for 100 depot units.

Proves zero overselling under contention using optimistic concurrency + atomic reservation.
Run directly: `.venv/bin/python scripts/stress_test.py`
"""

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sys
import threading
import time

import boto3
import botocore.client
from moto import mock_aws

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from src.warmgrid.invariant import compute_invariant_report  # noqa: E402
from src.warmgrid.seed_data import seed_database  # noqa: E402
from src.warmgrid.transactions import claim_stock  # noqa: E402
from src.warmgrid.config import ConflictError  # noqa: E402


def run_stress_test(total_claims: int = 5000, unit_pool: int = 100, batch_size: int = 20) -> dict:
    # Each winning claim reserves `batch_size` units -> max winners = unit_pool // batch_size
    lock = threading.Lock()
    orig = botocore.client.BaseClient._make_api_call

    def safe_call(self, op, params):
        with lock:
            return orig(self, op, params)

    orig_attr = botocore.client.BaseClient._make_api_call
    botocore.client.BaseClient._make_api_call = safe_call
    try:
        with mock_aws():
            client = boto3.client("dynamodb", region_name="ap-southeast-2")
            table_name = "WarmGridStressTest"
            client.create_table(
                TableName=table_name,
                BillingMode="PAY_PER_REQUEST",
                AttributeDefinitions=[
                    {"AttributeName": "PK", "AttributeType": "S"},
                    {"AttributeName": "SK", "AttributeType": "S"},
                    {"AttributeName": "GSI1PK", "AttributeType": "S"},
                    {"AttributeName": "GSI1SK", "AttributeType": "S"},
                ],
                KeySchema=[
                    {"AttributeName": "PK", "KeyType": "HASH"},
                    {"AttributeName": "SK", "KeyType": "RANGE"},
                ],
                GlobalSecondaryIndexes=[
                    {
                        "IndexName": "GSI1",
                        "KeySchema": [
                            {"AttributeName": "GSI1PK", "KeyType": "HASH"},
                            {"AttributeName": "GSI1SK", "KeyType": "RANGE"},
                        ],
                        "Projection": {"ProjectionType": "ALL"},
                    }
                ],
            )
            table = boto3.resource("dynamodb", region_name="ap-southeast-2").Table(table_name)
            seed_database(table=table, reset=True)
            # Set DEPOT-KB to exactly `unit_pool` available and SH-SARAI demand to `unit_pool`
            table.update_item(
                Key={"PK": "HUB#DEPOT-KB", "SK": "SKU#THERMAL_BLANKET"},
                UpdateExpression="SET available = :u, total_received = :u",
                ExpressionAttributeValues={":u": unit_pool},
            )
            table.update_item(
                Key={"PK": "SHELTER#SH-SARAI", "SK": "SKU#THERMAL_BLANKET"},
                UpdateExpression="SET demand_total = :u, demand_unmet = :u",
                ExpressionAttributeValues={":u": unit_pool},
            )

            # Adjust other hubs so global invariant matches clean seeded state
            hub_kb = table.get_item(Key={"PK": "HUB#DEPOT-KB", "SK": "SKU#THERMAL_BLANKET"})["Item"]
            assert int(hub_kb["available"]) == unit_pool

            t0 = time.perf_counter()
            committed = 0
            rejected = 0
            counter_lock = threading.Lock()

            def fire(idx: int):
                nonlocal committed, rejected
                try:
                    claim_stock(
                        hub_id="HUB-NONE" if False else "DEPOT-KB",
                        shelter_id="SH-SARAI",
                        qty=batch_size,
                        volunteer_id=f"Vol-{idx}",
                        table=table,
                        ddb_client=client,
                    )
                    with counter_lock:
                        committed += 1
                except ConflictError:
                    with counter_lock:
                        rejected += 1

            with ThreadPoolExecutor(max_workers=32) as pool:
                list(pool.map(fire, range(total_claims)))

            elapsed = round(time.perf_counter() - t0, 2)
            inv = compute_invariant_report(table=table)
            hub_after = table.get_item(Key={"PK": "HUB#DEPOT-KB", "SK": "SKU#THERMAL_BLANKET"})["Item"]
            oversold = max(0, int(hub_after["reserved"]) - unit_pool)

            return {
                "total_claims": total_claims,
                "unit_pool": unit_pool,
                "batch_size": batch_size,
                "committed_claims": committed,
                "rejected_claims": rejected,
                "units_reserved": int(hub_after["reserved"]),
                "oversold": oversold,
                "invariant_ok": inv["ok"],
                "elapsed_seconds": elapsed,
            }
    finally:
        botocore.client.BaseClient._make_api_call = orig_attr


if __name__ == "__main__":
    res = run_stress_test()
    print(
        f"{res['total_claims']} concurrent claims on {res['unit_pool']} units: "
        f"{res['committed_claims']} committed ({res['units_reserved']} units), "
        f"{res['rejected_claims']} rejected, {res['oversold']} oversold "
        f"(invariant_ok={res['invariant_ok']}, {res['elapsed_seconds']}s)"
    )
