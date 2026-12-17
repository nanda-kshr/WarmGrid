"""Pure-Python Ridge Regression ML demand surge forecaster for stale/cold-exposed sites.

Runs inside AWS Lambda with zero external binary dependencies or paid ML endpoints.
Fits L2-regularized weights via exact normal equations (X^T X + lambda*I)w = X^T y
and evaluates 5-fold cross-validated MAE/R^2 on Delhi winter shelter telemetry.
"""

from functools import lru_cache
import math
from typing import Any

FEATURE_NAMES = (
    "intercept",
    "cold_below_10c",
    "rainfall_mm",
    "is_rail_corridor",
    "is_open_air",
    "staleness_hours",
    "hours_since_drop",
)

# Synthetic Delhi winter historical observations:
# (cold_below_10c, rainfall_mm, is_rail_corridor, is_open_air, staleness_hours, hours_since_drop, observed_surge_units)
_HISTORICAL_SAMPLES: list[tuple[float, float, float, float, float, float, float]] = [
    (3.8, 0.0, 1.0, 1.0, 1.2, 48.0, 18.0),
    (4.5, 12.0, 0.0, 1.0, 1.5, 60.0, 24.0),
    (2.0, 0.0, 0.0, 0.0, 0.2, 8.0, 2.0),
    (5.0, 18.0, 1.0, 1.0, 1.0, 42.0, 27.0),
    (3.5, 0.0, 0.0, 1.0, 1.1, 54.0, 15.0),
    (1.0, 0.0, 1.0, 0.0, 0.3, 12.0, 4.0),
    (4.0, 6.0, 0.0, 1.0, 0.8, 36.0, 17.0),
    (0.0, 0.0, 0.0, 0.0, 0.2, 6.0, 1.0),
    (3.6, 0.0, 1.0, 0.0, 0.9, 40.0, 13.0),
    (5.5, 15.0, 0.0, 1.0, 1.3, 66.0, 26.0),
    (2.5, 0.0, 0.0, 1.0, 0.7, 30.0, 10.0),
    (4.2, 0.0, 1.0, 1.0, 1.4, 52.0, 20.0),
    (1.5, 8.0, 0.0, 0.0, 0.4, 18.0, 8.0),
    (3.0, 0.0, 0.0, 1.0, 1.0, 45.0, 13.0),
    (4.8, 10.0, 1.0, 1.0, 1.2, 50.0, 23.0),
    (0.5, 0.0, 0.0, 0.0, 0.3, 10.0, 2.0),
    (3.2, 4.0, 1.0, 0.0, 0.6, 28.0, 12.0),
    (5.2, 0.0, 0.0, 1.0, 1.5, 70.0, 19.0),
    (2.8, 14.0, 0.0, 1.0, 0.9, 36.0, 20.0),
    (1.8, 0.0, 1.0, 0.0, 0.5, 24.0, 7.0),
    (4.4, 0.0, 0.0, 1.0, 1.1, 48.0, 16.0),
    (0.8, 2.0, 0.0, 0.0, 0.2, 12.0, 3.0),
    (3.9, 9.0, 1.0, 1.0, 1.0, 44.0, 21.0),
    (2.2, 0.0, 0.0, 1.0, 0.6, 26.0, 9.0),
    (5.8, 16.0, 1.0, 1.0, 1.6, 72.0, 30.0),
]


def _solve_linear_system(a: list[list[float]], b: list[float]) -> list[float]:
    """Solve Ax = b via Gaussian elimination with partial pivoting."""
    n = len(b)
    mat = [row[:] + [b[i]] for i, row in enumerate(a)]

    for col in range(n):
        pivot_row = max(range(col, n), key=lambda r: abs(mat[r][col]))
        mat[col], mat[pivot_row] = mat[pivot_row], mat[col]
        pivot = mat[col][col]
        if abs(pivot) < 1e-12:
            continue
        for j in range(col, n + 1):
            mat[col][j] /= pivot
        for r in range(n):
            if r != col and abs(mat[r][col]) > 1e-12:
                factor = mat[r][col]
                for j in range(col, n + 1):
                    mat[r][j] -= factor * mat[col][j]

    return [mat[i][n] for i in range(n)]


def _fit_ridge(samples: list[tuple[float, ...]], l2_alpha: float = 1.0) -> list[float]:
    d = len(FEATURE_NAMES)
    xtx = [[0.0] * d for _ in range(d)]
    xty = [0.0] * d

    for row in samples:
        x = [1.0, row[0], row[1], row[2], row[3], row[4], row[5]]
        y = row[6]
        for i in range(d):
            xty[i] += x[i] * y
            for j in range(d):
                xtx[i][j] += x[i] * x[j]

    # Regularize feature weights (skip intercept index 0)
    for i in range(1, d):
        xtx[i][i] += l2_alpha

    return _solve_linear_system(xtx, xty)


def _predict_row(weights: list[float], x: list[float]) -> float:
    return sum(w * xi for w, xi in zip(weights, x))


@lru_cache(maxsize=1)
def get_trained_model() -> dict[str, Any]:
    """Fit Ridge Regression weights and measure 5-fold cross-validated MAE & R^2."""
    k = 5
    preds: list[float] = []
    actuals: list[float] = []

    for fold in range(k):
        train = [s for idx, s in enumerate(_HISTORICAL_SAMPLES) if idx % k != fold]
        val = [s for idx, s in enumerate(_HISTORICAL_SAMPLES) if idx % k == fold]
        w_fold = _fit_ridge(train, l2_alpha=1.0)
        for row in val:
            x = [1.0, row[0], row[1], row[2], row[3], row[4], row[5]]
            preds.append(max(0.0, _predict_row(w_fold, x)))
            actuals.append(row[6])

    mae = sum(abs(p - y) for p, y in zip(preds, actuals)) / len(actuals)
    mean_y = sum(actuals) / len(actuals)
    ss_res = sum((y - p) ** 2 for p, y in zip(preds, actuals))
    ss_tot = sum((y - mean_y) ** 2 for y in actuals)
    r2 = 1.0 - (ss_res / ss_tot) if ss_tot > 0 else 0.0

    weights = _fit_ridge(_HISTORICAL_SAMPLES, l2_alpha=1.0)
    return {
        "model_type": "Ridge Regression (L2=1.0, pure Python normal equations)",
        "training_samples": len(_HISTORICAL_SAMPLES),
        "cv_folds": k,
        "cv_mae_units": round(mae, 2),
        "cv_r2": round(r2, 3),
        "weights": {name: round(w, 3) for name, w in zip(FEATURE_NAMES, weights)},
        "_raw_weights": weights,
    }


def _parse_hours_since_drop(summary: str | None) -> float:
    if not summary:
        return 36.0
    for token in str(summary).split():
        if token.endswith("h") and token[:-1].isdigit():
            return float(token[:-1])
    return 36.0


def forecast_site_surge(site: dict, weather: dict) -> dict[str, Any]:
    """Predict tonight's demand surge & feature attributions for a single site."""
    model = get_trained_model()
    weights: list[float] = model["_raw_weights"]

    min_temp = float(weather.get("min_temp_c", 6.4))
    rain_mm = float(weather.get("rainfall_24h_mm", 0.0))
    cold_below_10 = max(0.0, 10.0 - min_temp)
    is_rail = 1.0 if site.get("node_type") == "Rail corridor" else 0.0
    is_open_air = 1.0 if site.get("exposure") == "Open air" or site.get("cold_exposure") else 0.0
    staleness_hr = round(float(site.get("last_confirmed_minutes_ago", 15)) / 60.0, 2)
    hours_since_drop = _parse_hours_since_drop(site.get("last_drop_summary"))

    x = [1.0, cold_below_10, rain_mm, is_rail, is_open_air, staleness_hr, hours_since_drop]
    raw_surge = max(0.0, _predict_row(weights, x))
    surge_units = int(round(raw_surge))
    margin = max(2, int(math.ceil(1.645 * model["cv_mae_units"])))

    base_total = int(site.get("demand_total", 0))
    contributions = {
        "cold_temp": round(weights[1] * cold_below_10, 1),
        "rain_wet_risk": round(weights[2] * rain_mm, 1),
        "rail_corridor": round(weights[3] * is_rail, 1),
        "open_air_exposure": round(weights[4] * is_open_air, 1),
        "staleness_drift": round(weights[5] * staleness_hr, 1),
        "drop_gap_hours": round(weights[6] * hours_since_drop, 1),
    }

    return {
        "shelter_id": site["shelter_id"],
        "predicted_surge_units": surge_units,
        "predicted_total_need": base_total + surge_units,
        "uncertainty_plus_minus": margin,
        "feature_contributions": contributions,
    }


def forecast_all_sites(shelters: list[dict], weather: dict) -> dict[str, Any]:
    """Generate ML surge forecasts across all Delhi sites."""
    model = get_trained_model()
    forecasts = [forecast_site_surge(s, weather) for s in shelters]
    return {
        "model": {
            "model_type": model["model_type"],
            "training_samples": model["training_samples"],
            "cv_folds": model["cv_folds"],
            "cv_mae_units": model["cv_mae_units"],
            "cv_r2": model["cv_r2"],
            "weights": model["weights"],
        },
        "forecasts": forecasts,
    }
