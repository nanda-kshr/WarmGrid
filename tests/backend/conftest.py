"""Pytest fixtures for WarmGrid backend tests using moto DynamoDB."""

import os
from pathlib import Path
import sys
import threading

import boto3
import botocore.client
from moto import mock_aws
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[2] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from src.warmgrid.seed_data import seed_database  # noqa: E402


@pytest.fixture
def ddb_env(monkeypatch):
    """Spin up an isolated in-memory DynamoDB table matching template.yaml."""
    table_name = "WarmGridTable-test"
    monkeypatch.setenv("TABLE_NAME", table_name)
    monkeypatch.setenv("AWS_DEFAULT_REGION", "ap-south-1")
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "testing")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "testing")
    monkeypatch.setenv("DEFAULT_LEASE_SECONDS", "900")
    monkeypatch.setenv("WARMGRID_DISABLE_LIVE_WEATHER", "1")
    monkeypatch.delenv("LEASE_EXPIRER_ARN", raising=False)
    monkeypatch.delenv("SCHEDULER_ROLE_ARN", raising=False)

    # Moto's in-memory DynamoDB dict backend is not thread-safe under parallel
    # TransactWriteItems calls; serialize mock API calls just as DynamoDB does on AWS.
    moto_lock = threading.Lock()
    orig_make_api_call = botocore.client.BaseClient._make_api_call

    def thread_safe_make_api_call(self, operation_name, api_params):
        with moto_lock:
            return orig_make_api_call(self, operation_name, api_params)

    monkeypatch.setattr(botocore.client.BaseClient, "_make_api_call", thread_safe_make_api_call)

    with mock_aws():
        client = boto3.client("dynamodb", region_name="ap-south-1")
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
        resource = boto3.resource("dynamodb", region_name="ap-south-1")
        table = resource.Table(table_name)
        seed_database(table=table, reset=True)
        yield {"table": table, "client": client}
