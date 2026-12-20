import math


EARTH_RADIUS_M = 6371000.0


def haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Return great-circle distance in meters between two WGS84 coordinates."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return 2.0 * EARTH_RADIUS_M * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def estimate_eta_minutes(lat1: float, lon1: float, lat2: float, lon2: float, speed_kmh: float = 25.0) -> float:
    """Estimate travel ETA in minutes assuming average urban speed (default 25 km/h)."""
    dist_km = haversine_meters(lat1, lon1, lat2, lon2) / 1000.0
    if speed_kmh <= 0:
        return 60.0
    return round(max(2.0, (dist_km / speed_kmh) * 60.0), 1)


def coarsen_coords(lat: float, lon: float) -> tuple[float, float]:
    """Round coordinates to ~110m-300m grid for public map privacy."""
    return round(float(lat), 3), round(float(lon), 3)
