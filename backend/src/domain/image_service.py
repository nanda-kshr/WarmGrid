import os
from typing import Any

try:
    import boto3
    from botocore.exceptions import BotoCoreError, ClientError
except ImportError:
    boto3 = None
    BotoCoreError = Exception
    ClientError = Exception


HUMAN_LABELS = {
    "person", "human", "man", "woman", "child", "boy", "girl", "elderly",
    "senior", "people", "crowd", "pedestrian", "face", "portrait",
}
ANIMAL_LABELS = {
    "animal", "dog", "puppy", "cat", "kitten", "cow", "cattle", "calf",
    "pet", "mammal", "canine", "feline", "horse", "bird", "livestock", "stray",
}


def is_valid_dhash(val: str | None) -> bool:
    if not val or not isinstance(val, str):
        return False
    clean = val.strip().lower()
    if len(clean) != 16:
        return False
    try:
        int(clean, 16)
        return True
    except ValueError:
        return False


def dhash_hamming_distance(hash_a: str | None, hash_b: str | None) -> int | None:
    """Return Hamming distance (0..64) between two 16-hex-char 64-bit dHash strings."""
    if not is_valid_dhash(hash_a) or not is_valid_dhash(hash_b):
        return None
    xor = int(hash_a, 16) ^ int(hash_b, 16)
    return xor.bit_count()


def dhash_similarity(hash_a: str | None, hash_b: str | None) -> float:
    dist = dhash_hamming_distance(hash_a, hash_b)
    if dist is None:
        return 0.0
    return round(1.0 - (dist / 64.0), 3)


def label_similarity(labels_a: list[str] | None, labels_b: list[str] | None) -> float:
    sa = {str(x).strip().lower() for x in (labels_a or []) if str(x).strip()}
    sb = {str(x).strip().lower() for x in (labels_b or []) if str(x).strip()}
    if not sa or not sb:
        return 0.0
    return round(len(sa & sb) / len(sa | sb), 3)


def check_category_match(category: str, labels: list[str]) -> dict[str, Any]:
    if not labels:
        return {"matched": None, "note": "No photo labels detected"}
    low = {str(x).strip().lower() for x in labels}
    has_human = bool(low & HUMAN_LABELS)
    has_animal = bool(low & ANIMAL_LABELS)

    if category == "PERSON_COLD":
        if has_human:
            return {"matched": True, "note": "Photo matches Person category"}
        if has_animal and not has_human:
            return {"matched": False, "note": "Photo appears to show an animal, not a person"}
        return {"matched": None, "note": "No clear person/animal label in photo"}

    if category in ("ANIMAL_INJURED", "ANIMAL_COLD"):
        if has_animal:
            return {"matched": True, "note": "Photo matches Animal category"}
        if has_human and not has_animal:
            return {"matched": False, "note": "Photo appears to show a person, not an animal"}
        return {"matched": None, "note": "No clear person/animal label in photo"}

    return {"matched": None, "note": "Unknown category"}


def detect_image_labels(bucket: str | None, photo_key: str | None) -> dict[str, Any]:
    """Call Amazon Rekognition DetectLabels on an uploaded S3 photo (no face biometrics)."""
    if not bucket or not photo_key or boto3 is None:
        return {"labels": [], "source": "local-no-rekognition"}
    region = os.environ.get("AWS_REGION") or os.environ.get("TRANSLATE_REGION") or "ap-southeast-2"
    try:
        client = boto3.client("rekognition", region_name=region)
        res = client.detect_labels(
            Image={"S3Object": {"Bucket": bucket, "Name": photo_key}},
            MaxLabels=12,
            MinConfidence=65.0,
        )
        labels = [str(lbl["Name"]) for lbl in res.get("Labels", []) if lbl.get("Name")]
        return {"labels": labels, "source": "amazon-rekognition"}
    except (ClientError, BotoCoreError, Exception) as exc:
        err_code = getattr(exc, "response", {}).get("Error", {}).get("Code", type(exc).__name__)
        return {"labels": [], "source": f"rekognition-unavailable ({err_code})"}
