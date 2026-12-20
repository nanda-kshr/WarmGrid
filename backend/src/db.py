from decimal import Decimal
import json
import os
from pathlib import Path
from threading import Lock
from typing import Any

try:
    import boto3
    from boto3.dynamodb.conditions import Key
    from botocore.exceptions import ClientError
except ImportError:
    boto3 = None
    Key = None
    ClientError = Exception


def to_ddb_safe(obj: Any) -> Any:
    if isinstance(obj, float):
        return Decimal(str(obj))
    if isinstance(obj, dict):
        return {k: to_ddb_safe(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [to_ddb_safe(v) for v in obj]
    return obj


def from_ddb(obj: Any) -> Any:
    if isinstance(obj, Decimal):
        if obj % 1 == 0:
            return int(obj)
        return float(obj)
    if isinstance(obj, dict):
        return {k: from_ddb(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [from_ddb(v) for v in obj]
    return obj


class LocalJsonStore:
    """Thread-safe local JSON store mimicking DynamoDB PK/SK/GSI1 operations for dev & tests."""

    def __init__(self, path: str) -> None:
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = Lock()
        if not self.path.exists():
            self.path.write_text("{}", encoding="utf-8")

    def _load(self) -> dict[str, dict[str, Any]]:
        try:
            return json.loads(self.path.read_text(encoding="utf-8"))
        except (FileNotFoundError, json.JSONDecodeError):
            return {}

    def _save(self, data: dict[str, dict[str, Any]]) -> None:
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, default=str), encoding="utf-8")
        tmp.replace(self.path)

    @staticmethod
    def _key(pk: str, sk: str) -> str:
        return f"{pk}||{sk}"

    def get_item(self, pk: str, sk: str) -> dict[str, Any] | None:
        with self._lock:
            data = self._load()
            item = data.get(self._key(pk, sk))
            return json.loads(json.dumps(item)) if item else None

    def put_item(self, item: dict[str, Any], expected_version: int | None = None) -> None:
        pk = item["PK"]
        sk = item["SK"]
        k = self._key(pk, sk)
        with self._lock:
            data = self._load()
            existing = data.get(k)
            if expected_version is not None:
                cur_ver = int(existing.get("version", 0)) if existing else 0
                if cur_ver != expected_version:
                    raise ValueError(f"Version conflict: expected {expected_version}, got {cur_ver}")
            data[k] = json.loads(json.dumps(item, default=str))
            self._save(data)

    def query_pk(self, pk: str, sk_prefix: str = "") -> list[dict[str, Any]]:
        with self._lock:
            data = self._load()
            items = [
                v
                for v in data.values()
                if v.get("PK") == pk and str(v.get("SK", "")).startswith(sk_prefix)
            ]
            items.sort(key=lambda x: str(x.get("SK", "")))
            return items

    def query_gsi1(self, gsi1pk: str) -> list[dict[str, Any]]:
        with self._lock:
            data = self._load()
            items = [v for v in data.values() if v.get("GSI1PK") == gsi1pk]
            items.sort(key=lambda x: str(x.get("GSI1SK", "")))
            return items

    def scan_prefix(self, pk_prefix: str, sk: str = "META") -> list[dict[str, Any]]:
        with self._lock:
            data = self._load()
            return [
                v
                for v in data.values()
                if str(v.get("PK", "")).startswith(pk_prefix) and v.get("SK") == sk
            ]

    def clear_all(self, preserve_prefixes: tuple[str, ...] = ()) -> None:
        with self._lock:
            if not preserve_prefixes:
                self._save({})
                return
            data = self._load()
            kept = {
                k: v
                for k, v in data.items()
                if any(str(v.get("PK", "")).startswith(p) for p in preserve_prefixes)
            }
            self._save(kept)


class DynamoStore:
    """Amazon DynamoDB single-table repository."""

    def __init__(self, table_name: str, endpoint_url: str | None = None) -> None:
        kwargs: dict[str, Any] = {}
        if endpoint_url:
            kwargs["endpoint_url"] = endpoint_url
        region = os.environ.get("AWS_REGION") or os.environ.get("AWS_DEFAULT_REGION")
        if region:
            kwargs["region_name"] = region
        resource = boto3.resource("dynamodb", **kwargs)
        self.table = resource.Table(table_name)

    def get_item(self, pk: str, sk: str) -> dict[str, Any] | None:
        res = self.table.get_item(Key={"PK": pk, "SK": sk})
        item = res.get("Item")
        return from_ddb(item) if item else None

    def put_item(self, item: dict[str, Any], expected_version: int | None = None) -> None:
        safe_item = to_ddb_safe(item)
        kwargs: dict[str, Any] = {"Item": safe_item}
        if expected_version is not None:
            kwargs["ConditionExpression"] = "version = :v"
            kwargs["ExpressionAttributeValues"] = {":v": expected_version}
        try:
            self.table.put_item(**kwargs)
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
                raise ValueError("Version conflict on optimistic lock") from exc
            raise

    def query_pk(self, pk: str, sk_prefix: str = "") -> list[dict[str, Any]]:
        cond = Key("PK").eq(pk)
        if sk_prefix:
            cond = cond & Key("SK").begins_with(sk_prefix)
        items: list[dict[str, Any]] = []
        resp = self.table.query(KeyConditionExpression=cond)
        items.extend(resp.get("Items", []))
        while "LastEvaluatedKey" in resp:
            resp = self.table.query(
                KeyConditionExpression=cond,
                ExclusiveStartKey=resp["LastEvaluatedKey"],
            )
            items.extend(resp.get("Items", []))
        return [from_ddb(i) for i in items]

    def clear_all(self, preserve_prefixes: tuple[str, ...] = ()) -> None:
        items: list[dict[str, Any]] = []
        resp = self.table.scan(ProjectionExpression="PK, SK")
        items.extend(resp.get("Items", []))
        while "LastEvaluatedKey" in resp:
            resp = self.table.scan(
                ProjectionExpression="PK, SK",
                ExclusiveStartKey=resp["LastEvaluatedKey"],
            )
            items.extend(resp.get("Items", []))
        for it in items:
            if preserve_prefixes and any(str(it.get("PK", "")).startswith(p) for p in preserve_prefixes):
                continue
            self.table.delete_item(Key={"PK": it["PK"], "SK": it["SK"]})

    def query_gsi1(self, gsi1pk: str) -> list[dict[str, Any]]:
        cond = Key("GSI1PK").eq(gsi1pk)
        items: list[dict[str, Any]] = []
        resp = self.table.query(IndexName="GSI1", KeyConditionExpression=cond)
        items.extend(resp.get("Items", []))
        while "LastEvaluatedKey" in resp:
            resp = self.table.query(
                IndexName="GSI1",
                KeyConditionExpression=cond,
                ExclusiveStartKey=resp["LastEvaluatedKey"],
            )
            items.extend(resp.get("Items", []))
        return [from_ddb(i) for i in items]

    def clear_all(self, preserve_prefixes: tuple[str, ...] = ()) -> None:
        items: list[dict[str, Any]] = []
        resp = self.table.scan(ProjectionExpression="PK, SK")
        items.extend(resp.get("Items", []))
        while "LastEvaluatedKey" in resp:
            resp = self.table.scan(
                ProjectionExpression="PK, SK",
                ExclusiveStartKey=resp["LastEvaluatedKey"],
            )
            items.extend(resp.get("Items", []))
        for it in items:
            if preserve_prefixes and any(str(it.get("PK", "")).startswith(p) for p in preserve_prefixes):
                continue
            self.table.delete_item(Key={"PK": it["PK"], "SK": it["SK"]})

    def scan_prefix(self, pk_prefix: str, sk: str = "META") -> list[dict[str, Any]]:
        from boto3.dynamodb.conditions import Attr

        fe = Attr("PK").begins_with(pk_prefix) & Attr("SK").eq(sk)
        items: list[dict[str, Any]] = []
        resp = self.table.scan(FilterExpression=fe)
        items.extend(resp.get("Items", []))
        while "LastEvaluatedKey" in resp:
            resp = self.table.scan(
                FilterExpression=fe,
                ExclusiveStartKey=resp["LastEvaluatedKey"],
            )
            items.extend(resp.get("Items", []))
        return [from_ddb(i) for i in items]

    def clear_all(self, preserve_prefixes: tuple[str, ...] = ()) -> None:
        items: list[dict[str, Any]] = []
        resp = self.table.scan(ProjectionExpression="PK, SK")
        items.extend(resp.get("Items", []))
        while "LastEvaluatedKey" in resp:
            resp = self.table.scan(
                ProjectionExpression="PK, SK",
                ExclusiveStartKey=resp["LastEvaluatedKey"],
            )
            items.extend(resp.get("Items", []))
        for it in items:
            if preserve_prefixes and any(str(it.get("PK", "")).startswith(p) for p in preserve_prefixes):
                continue
            self.table.delete_item(Key={"PK": it["PK"], "SK": it["SK"]})


_STORE_SINGLETON = None


def get_store():
    global _STORE_SINGLETON
    if _STORE_SINGLETON is not None:
        return _STORE_SINGLETON
    local_path = os.environ.get("LOCAL_STORE_PATH")
    table_name = os.environ.get("TABLE_NAME")
    if local_path or not table_name or boto3 is None:
        path = local_path or "/tmp/winterrescue-local-store.json"
        _STORE_SINGLETON = LocalJsonStore(path)
    else:
        endpoint_url = os.environ.get("DYNAMODB_ENDPOINT_URL")
        _STORE_SINGLETON = DynamoStore(table_name, endpoint_url=endpoint_url)
    return _STORE_SINGLETON


def reset_store_singleton() -> None:
    global _STORE_SINGLETON
    _STORE_SINGLETON = None
