from datetime import datetime, timedelta, timezone
from typing import Any
import urllib.request
import xml.etree.ElementTree as ET


SACHET_RSS_URL = "https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml"

COLD_KEYWORDS = (
    "cold wave",
    "cold day",
    "severe cold",
    "frost",
    "fog",
    "dense fog",
    "chill",
    "temperature",
    "शीत लहर",
    "कोहरा",
    "delhi",
    "ncr",
    "haryana",
    "uttar pradesh",
)

BUNDLED_CAP_ALERT = {
    "id": "SACHET-CAP-DELHI-CW-01",
    "title": "Severe Cold Wave & Dense Fog Warning — Delhi NCR",
    "severity": "SEVERE",
    "color": "RED",
    "areaDesc": "NCT Delhi, Noida, Gurugram, Faridabad, Ghaziabad",
    "centerLat": 28.6139,
    "centerLon": 77.2090,
    "radiusKm": 28.0,
    "description": "Minimum temperature 3.2C with severe cold wave conditions across Delhi NCR overnight. High hypothermia risk for unhoused persons and street animals.",
    "source": "CACHED_FALLBACK",
    "publishedAt": "2026-12-20T05:30:00+05:30",
    "simulated": True,
}


def fetch_sachet_cold_alerts(timeout_sec: float = 5.0) -> dict[str, Any]:
    """Fetch NDMA SACHET public RSS and keep cold-wave related items, falling back cleanly."""
    now = datetime.now(timezone.utc)
    expires_at = (now + timedelta(hours=6)).isoformat()
    try:
        req = urllib.request.Request(
            SACHET_RSS_URL,
            headers={"User-Agent": "WinterRescue-NGO-Console/1.0"},
        )
        with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
            xml_bytes = resp.read()
        root = ET.fromstring(xml_bytes)
        matched: list[dict[str, Any]] = []
        for item in root.findall(".//item"):
            title = (item.findtext("title") or "").strip()
            desc = (item.findtext("description") or "").strip()
            pub = (item.findtext("pubDate") or "").strip()
            link = (item.findtext("link") or "").strip()
            hay = f"{title} {desc}".lower()
            if any(kw in hay for kw in COLD_KEYWORDS):
                sev = "SEVERE" if ("severe" in hay or "red" in hay) else ("ORANGE" if "orange" in hay or "cold wave" in hay else "YELLOW")
                matched.append(
                    {
                        "id": f"SACHET-{abs(hash(title)) % 100000}",
                        "title": title,
                        "severity": sev,
                        "color": "RED" if sev == "SEVERE" else sev,
                        "areaDesc": "India / North India Region",
                        "centerLat": 28.6139,
                        "centerLon": 77.2090,
                        "radiusKm": 28.0,
                        "description": desc[:320],
                        "link": link,
                        "source": "NDMA_SACHET",
                        "publishedAt": pub or now.isoformat(),
                        "simulated": False,
                    }
                )
        if matched:
            top_sev = matched[0]["severity"]
            return {
                "alertMode": top_sev,
                "source": "NDMA_SACHET",
                "lastSuccessfulPoll": now.isoformat(),
                "lastPollStatus": f"OK ({len(matched)} cold-related item(s))",
                "expiresAt": expires_at,
                "alerts": matched[:5],
            }
        return {
            "alertMode": "SEVERE",
            "source": "CACHED_FALLBACK",
            "lastSuccessfulPoll": now.isoformat(),
            "lastPollStatus": "SACHET reachable; no cold-wave item matched — using cached Delhi NCR CAP sample",
            "expiresAt": expires_at,
            "alerts": [BUNDLED_CAP_ALERT],
        }
    except Exception as exc:
        return {
            "alertMode": "SEVERE",
            "source": "CACHED_FALLBACK",
            "lastSuccessfulPoll": now.isoformat(),
            "lastPollStatus": f"Fallback active ({type(exc).__name__})",
            "expiresAt": expires_at,
            "alerts": [BUNDLED_CAP_ALERT],
        }
