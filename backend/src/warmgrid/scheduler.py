"""AWS EventBridge Scheduler helper for deterministic pickup lease expiration."""

from datetime import datetime, timedelta, timezone
import json
import os
import boto3
from aws_lambda_powertools import Logger

logger = Logger(child=True)


def create_lease_schedule(
    assignment_id: str,
    lease_seconds: int,
    schedule_name: str | None = None,
) -> str | None:
    """Create a one-shot EventBridge Schedule to expire an unclaimed reservation.

    Returns the schedule name if EventBridge env vars are configured, else None (local/unit test).
    """
    target_arn = os.environ.get("LEASE_EXPIRER_ARN")
    role_arn = os.environ.get("SCHEDULER_ROLE_ARN")
    if not target_arn or not role_arn:
        logger.info(
            "Skipping EventBridge Scheduler creation (env vars not set)",
            extra={"assignment_id": assignment_id},
        )
        return None

    name = schedule_name or f"warmgrid-lease-{assignment_id}"
    fire_at = datetime.now(timezone.utc) + timedelta(seconds=max(5, int(lease_seconds)))
    # EventBridge Scheduler at() requires yyyy-mm-ddThh:mm:ss without fractional seconds or Z
    at_expr = f"at({fire_at.strftime('%Y-%m-%dT%H:%M:%S')})"

    client = boto3.client("scheduler")
    client.create_schedule(
        Name=name,
        ScheduleExpression=at_expr,
        ScheduleExpressionTimezone="UTC",
        FlexibleTimeWindow={"Mode": "OFF"},
        ActionAfterCompletion="DELETE",
        Target={
            "Arn": target_arn,
            "RoleArn": role_arn,
            "Input": json.dumps({"assignment_id": assignment_id, "schedule_name": name}),
        },
    )
    logger.info(
        "Created EventBridge lease expiry schedule",
        extra={"assignment_id": assignment_id, "schedule_name": name, "at": at_expr},
    )
    return name


def delete_lease_schedule(schedule_name: str | None) -> None:
    """Cancel an active EventBridge schedule when a volunteer picks up on time."""
    if not schedule_name:
        return
    if not os.environ.get("LEASE_EXPIRER_ARN"):
        return

    client = boto3.client("scheduler")
    try:
        client.delete_schedule(Name=schedule_name)
        logger.info("Deleted EventBridge lease schedule", extra={"schedule_name": schedule_name})
    except client.exceptions.ResourceNotFoundException:
        pass
