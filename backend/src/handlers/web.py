"""Serve private S3 frontend assets over HTTPS via API Gateway HTTP API (CloudFront-free fallback)."""

import base64
import mimetypes
import os

import boto3
from botocore.exceptions import ClientError

def _get_s3():
    return boto3.client("s3")


_TEXT_EXTENSIONS = (".html", ".js", ".mjs", ".css", ".json", ".svg", ".txt", ".map")


def _get_content_type(key: str) -> str:
    if key.endswith(".js") or key.endswith(".mjs"):
        return "application/javascript; charset=utf-8"
    if key.endswith(".css"):
        return "text/css; charset=utf-8"
    if key.endswith(".html"):
        return "text/html; charset=utf-8"
    if key.endswith(".woff2"):
        return "font/woff2"
    if key.endswith(".woff"):
        return "font/woff"
    guessed, _ = mimetypes.guess_type(key)
    return guessed or "application/octet-stream"


def lambda_handler(event, context):
    bucket = os.environ["FRONTEND_BUCKET"]
    raw_path = (event.get("rawPath") or "/").lstrip("/")
    key = raw_path or "index.html"

    # Security: prevent path traversal
    if ".." in key:
        return {"statusCode": 400, "body": "Invalid path"}

    s3 = _get_s3()
    try:
        obj = s3.get_object(Bucket=bucket, Key=key)
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "")
        if code in ("NoSuchKey", "404") and not key.startswith("assets/"):
            key = "index.html"
            try:
                obj = s3.get_object(Bucket=bucket, Key=key)
            except ClientError:
                return {"statusCode": 404, "body": "Frontend not uploaded yet"}
        else:
            return {"statusCode": 404, "body": "Asset not found"}

    raw_bytes = obj["Body"].read()
    content_type = _get_content_type(key)
    is_text = key.endswith(_TEXT_EXTENSIONS)
    cache_control = "no-cache" if key == "index.html" else "public, max-age=31536000, immutable"

    if is_text:
        return {
            "statusCode": 200,
            "isBase64Encoded": False,
            "headers": {"Content-Type": content_type, "Cache-Control": cache_control},
            "body": raw_bytes.decode("utf-8"),
        }

    return {
        "statusCode": 200,
        "isBase64Encoded": True,
        "headers": {"Content-Type": content_type, "Cache-Control": cache_control},
        "body": base64.b64encode(raw_bytes).decode("ascii"),
    }
