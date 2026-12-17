"""Lambda handler invoked by Amazon EventBridge Scheduler when a pickup lease expires."""

from aws_lambda_powertools import Logger
from src.warmgrid.invariant import compute_invariant_report
from src.warmgrid.transactions import expire_lease

logger = Logger()


@logger.inject_lambda_context(log_event=True)
def lambda_handler(event, context):
    assignment_id = event.get("assignment_id")
    if not assignment_id:
        logger.warning("Missing assignment_id in EventBridge payload")
        return {"expired": False, "reason": "missing_assignment_id"}

    result = expire_lease(assignment_id=assignment_id, actor="eventbridge-scheduler", force=False)
    inv = compute_invariant_report()
    logger.info(
        "Lease expiry processed",
        extra={"assignment_id": assignment_id, "expired": result.get("expired"), "invariant_ok": inv["ok"]},
    )
    return {**result, "invariant": inv}
