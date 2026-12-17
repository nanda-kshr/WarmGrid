"""Pytest fixtures for WarmGrid backend tests using moto DynamoDB."""

import os
from pathlib import Path
import sys

import boto3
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
    monkeypatch.delenv("LEASE_EXPIRER_ARN", raising=False)
    monkeypatch.delenv("SCHEDULER_ROLE_ARN", raising=False)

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
