from __future__ import annotations

from datetime import date, timedelta
from math import sqrt
from statistics import mean
from sqlalchemy.orm import Session

from ..models import Child, GrowthRecord

MODEL_VERSION = "personal-trajectory-conformal-demo-v2"


def _linear_predict(records: list[GrowthRecord], target_date: date) -> tuple[float, float]:
    origin = records[0].measured_on
    xs = [(r.measured_on - origin).days for r in records]
    ys = [r.weight_kg for r in records]
    x_bar, y_bar = mean(xs), mean(ys)
    denominator = sum((x - x_bar) ** 2 for x in xs)
    if denominator <= 0:
        return ys[-1], 0.0
    slope = sum((x - x_bar) * (y - y_bar) for x, y in zip(xs, ys)) / denominator
    intercept = y_bar - slope * x_bar
    target_x = (target_date - origin).days
    return intercept + slope * target_x, slope


def _quantile(values: list[float], q: float) -> float:
    if not values:
        return 0.12
    ordered = sorted(values)
    position = (len(ordered) - 1) * q
    lo = int(position)
    hi = min(lo + 1, len(ordered) - 1)
    fraction = position - lo
    return ordered[lo] * (1 - fraction) + ordered[hi] * fraction


def _is_validation_child(child_id: int) -> bool:
    # Stable split across seeded dataset and reruns.
    return child_id % 5 == 0


def _collect_backtest_errors(db: Session) -> dict:
    """Walk-forward evaluation with independent 15- and 30-day targets.

    Origins are held at or after the fourth valid observation. For each origin,
    the closest future observation within +/- 5 days of the target horizon is
    selected. A stable child-level split prevents measurements from one child
    appearing in both calibration and holdout sets.
    """
    train_errors = {15: [], 30: []}
    test_errors = {15: [], 30: []}
    histories = db.query(GrowthRecord).order_by(GrowthRecord.child_id, GrowthRecord.measured_on).all()
    by_child: dict[int, list[GrowthRecord]] = {}
    for record in histories:
        if record.who_implausible or record.velocity_implausible:
            continue
        by_child.setdefault(record.child_id, []).append(record)

    for child_id, history in by_child.items():
        history.sort(key=lambda r: r.measured_on)
        if len(history) < 7:
            continue
        destination = test_errors if _is_validation_child(child_id) else train_errors
        # Each origin uses at least four observations, then searches future records
        # separately for 15- and 30-day targets.
        for origin_idx in range(3, len(history) - 1):
            training = history[: origin_idx + 1]
            origin_date = training[-1].measured_on
            for horizon in (15, 30):
                target_candidates = [
                    item for item in history[origin_idx + 1 :]
                    if abs((item.measured_on - origin_date).days - horizon) <= 5
                ]
                if not target_candidates:
                    continue
                target = min(target_candidates, key=lambda item: abs((item.measured_on - origin_date).days - horizon))
                predicted, _ = _linear_predict(training, target.measured_on)
                destination[horizon].append(abs(target.weight_kg - predicted))

    return {"train": train_errors, "test": test_errors}


def forecast_calibration(db: Session) -> dict:
    errors = _collect_backtest_errors(db)
    report = {}
    for horizon in (15, 30):
        calibration = errors["train"][horizon]
        evaluation = errors["test"][horizon]
        q80 = _quantile(calibration, 0.80)
        mae = mean(evaluation) if evaluation else None
        rmse = sqrt(mean([v * v for v in evaluation])) if evaluation else None
        coverage = sum(1 for value in evaluation if value <= q80) / len(evaluation) if evaluation else None
        report[str(horizon)] = {
            "horizon_days": horizon,
            "calibration_windows": len(calibration),
            "holdout_windows": len(evaluation),
            "mae_kg": round(mae, 3) if mae is not None else None,
            "rmse_kg": round(rmse, 3) if rmse is not None else None,
            "absolute_error_q80_kg": round(q80, 3),
            "holdout_interval_coverage": round(coverage, 3) if coverage is not None else None,
            "calibration_source": "ORIGINAL_SYNTHETIC_DATASET",
        }
    enough = all(report[str(h)]["calibration_windows"] >= 30 and report[str(h)]["holdout_windows"] >= 10 for h in (15, 30))
    return {
        "model_version": MODEL_VERSION,
        "status": "SYNTHETIC_BACKTEST_AVAILABLE" if enough else "INSUFFICIENT_BACKTEST_WINDOWS",
        "is_clinically_validated": False,
        "split": "Stable 80/20 child-level split; walk-forward temporal evaluation within each child history.",
        "metrics": report,
        "limitations": [
            "Back-test errors and coverage are calculated on this original synthetic dataset; they are not evidence of clinical performance.",
            "A production model must be re-calibrated and evaluated on authorised, de-identified longitudinal measurements with public-health review.",
            "The forecast is a short-horizon personal-trend projection, not a WHO growth standard or diagnosis.",
        ],
    }


def build_forecast(db: Session, child: Child) -> dict:
    records = (
        db.query(GrowthRecord).filter(GrowthRecord.child_id == child.id)
        .order_by(GrowthRecord.measured_on).all()
    )
    valid = [r for r in records if r.weight_kg and r.weight_kg > 0 and not r.who_implausible and not r.velocity_implausible]
    if len(valid) < 4:
        return {"child_id": child.id, "eligible": False,
                "reason": "At least four valid measurements are required to estimate a personal trend.",
                "measurements_available": len(valid), "forecasts": [], "method": MODEL_VERSION,
                "calibration_status": "INSUFFICIENT_HISTORY", "limitations": ["No projection is shown when historical data is insufficient."]}
    if (valid[-1].measured_on - valid[0].measured_on).days < 45:
        return {"child_id": child.id, "eligible": False,
                "reason": "Valid measurements must span at least 45 days.",
                "measurements_available": len(valid), "forecasts": [], "method": MODEL_VERSION,
                "calibration_status": "INSUFFICIENT_HISTORY", "limitations": ["No projection is shown when historical data is insufficient."]}

    calibration = forecast_calibration(db)
    horizons = []
    latest = valid[-1]
    used = valid[-6:]
    for horizon in (15, 30):
        target_date = latest.measured_on + timedelta(days=horizon)
        expected, slope = _linear_predict(used, target_date)
        metrics = calibration["metrics"][str(horizon)]
        half_width = max(float(metrics["absolute_error_q80_kg"]), 0.08)
        horizons.append({
            "horizon_days": horizon,
            "target_date": target_date.isoformat(),
            "expected_weight_kg": round(max(0.1, expected), 2),
            "lower_weight_kg": round(max(0.1, expected - half_width), 2),
            "upper_weight_kg": round(expected + half_width, 2),
            "band_label": "Synthetic-data calibrated absolute-error band; not a clinical prediction interval",
            "calibration_windows": metrics["calibration_windows"],
            "holdout_coverage": metrics["holdout_interval_coverage"],
        })
    return {
        "child_id": child.id,
        "eligible": True,
        "reason": "Personal trajectory available; projections are for human-reviewed follow-up only.",
        "measurements_available": len(valid),
        "history_start": valid[0].measured_on.isoformat(),
        "history_end": latest.measured_on.isoformat(),
        "latest_weight_kg": latest.weight_kg,
        "estimated_slope_kg_per_day": round(_linear_predict(used, latest.measured_on + timedelta(days=1))[1], 5),
        "forecasts": horizons,
        "method": MODEL_VERSION,
        "calibration_status": calibration["status"],
        "calibration": calibration,
        "limitations": calibration["limitations"],
    }
