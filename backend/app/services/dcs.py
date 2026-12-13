from __future__ import annotations

import json
from collections import defaultdict
from datetime import date, timedelta
from math import sqrt
from sqlalchemy.orm import Session

from ..models import Centre, Child, DcsSnapshot, GrowthRecord

WEIGHTS = {
    "plausibility": 0.25,
    "digit_heaping": 0.20,
    "velocity": 0.20,
    "benchmark_fit": 0.20,
    "timeliness": 0.15,
}
ACTIVE_STATUSES = {"OPEN", "IN_PROGRESS", "REFERRED", "OVERDUE"}


def _clip(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, value))


def _month_start(value: date) -> date:
    return value.replace(day=1)


def _month_before(value: date) -> str:
    first = _month_start(value)
    previous_day = first - timedelta(days=1)
    return previous_day.strftime("%Y-%m")


def _records_for_centre(db: Session, centre: Centre, as_of: date):
    start = as_of - timedelta(days=90)
    return (
        db.query(GrowthRecord)
        .join(Child, Child.id == GrowthRecord.child_id)
        .filter(Child.centre_id == centre.id, GrowthRecord.measured_on >= start, GrowthRecord.measured_on <= as_of)
        .order_by(GrowthRecord.child_id, GrowthRecord.measured_on)
        .all()
    )


def _heaping_share(items: list[GrowthRecord]) -> float | None:
    if len(items) < 10:
        return None
    # Compare only devices recorded at 0.1 kg precision; coarser scales are not comparable.
    comparable = [r for r in items if abs((r.device_resolution_kg or 0.1) - 0.1) < 0.001]
    if len(comparable) < 10:
        return None
    return sum(1 for item in comparable if abs(item.weight_kg * 2 - round(item.weight_kg * 2)) < 1e-6) / len(comparable)


def calculate_dcs(db: Session, centre: Centre, as_of: date | None = None) -> dict:
    """Compute the pilot DCS. It is a weighted quality index, not a probability."""
    as_of = as_of or date.today()
    records = _records_for_centre(db, centre, as_of)
    enrolled = max(centre.enrolled_children, 0)
    last_30 = as_of - timedelta(days=30)
    measured_children = len({r.child_id for r in records if r.measured_on >= last_30})

    if len(records) < 10:
        return {
            "centre_id": centre.id, "centre_code": centre.code, "centre_name": centre.name,
            "district": centre.district, "score": None, "status": "INSUFFICIENT_DATA",
            "measurement_count_90d": len(records), "measured_children_30d": measured_children,
            "enrolled_children": enrolled, "components": {}, "component_notes": {},
            "weights": WEIGHTS, "possible_real_improvement": False,
            "trigger": "Insufficient data: no score or automated re-measurement trigger. Review coverage at the next routine visit.",
            "disclaimer": "DCS is an illustrative weighted data-quality index, not a probability of correctness or clinical score. Pilot calibration and independent audits are required.",
        }

    peer_records = (
        db.query(GrowthRecord)
        .join(Child, Child.id == GrowthRecord.child_id)
        .join(Centre, Centre.id == Child.centre_id)
        .filter(Centre.district == centre.district, Centre.id != centre.id,
                GrowthRecord.measured_on >= as_of - timedelta(days=90), GrowthRecord.measured_on <= as_of)
        .all()
    )

    components: dict[str, float | None] = {}
    notes: dict[str, str] = {}

    # P: imported z-scores are checked against WHO Anthro data-plausibility bounds.
    # If a row has no z-score, the WHO simplified field-table result is informational only.
    plausibility_flags = 0
    for record in records:
        payload = json.loads(record.validation_json) if record.validation_json else {}
        if record.who_implausible or payload.get("who_plausibility_review"):
            plausibility_flags += 1
    components["plausibility"] = _clip(1 - plausibility_flags / len(records))
    notes["plausibility"] = f"{plausibility_flags} of {len(records)} records have a WHO plausibility review flag. A review flag is not a diagnosis."

    # H: excess heaping relative to peer centres using the same 0.1 kg device resolution.
    centre_heap = _heaping_share(records)
    peer_heap = _heaping_share(peer_records)
    if centre_heap is not None and peer_heap is not None:
        excess = max(0.0, centre_heap - peer_heap - 0.10)
        components["digit_heaping"] = _clip(1 - excess / 0.30)
        notes["digit_heaping"] = f"Centre .0/.5 share {centre_heap:.0%}; peer reference {peer_heap:.0%}. Only comparable 0.1 kg devices are included."
    else:
        components["digit_heaping"] = None
        notes["digit_heaping"] = "Not scored: fewer than 10 comparable 0.1 kg readings in the centre or peer group."

    by_child: dict[int, list[GrowthRecord]] = defaultdict(list)
    for record in records:
        by_child[record.child_id].append(record)
    velocity_pairs = 0
    velocity_flags = 0
    for history in by_child.values():
        history.sort(key=lambda r: r.measured_on)
        for previous, current in zip(history, history[1:]):
            days = (current.measured_on - previous.measured_on).days
            if days < 7:
                continue
            velocity_pairs += 1
            if current.velocity_implausible:
                velocity_flags += 1
    components["velocity"] = _clip(1 - velocity_flags / velocity_pairs) if velocity_pairs else None
    notes["velocity"] = f"{velocity_flags} gross-change screening flags across {velocity_pairs} child-measurement pairs. This is a data-entry screen, not a clinical velocity classification."

    latest_by_child: dict[int, GrowthRecord] = {}
    for record in sorted(records, key=lambda item: item.measured_on):
        latest_by_child[record.child_id] = record
    latest_with_wfh = [r for r in latest_by_child.values() if r.z_score_wfh is not None]
    if centre.benchmark_wasting_rate is not None and len(latest_with_wfh) >= 10:
        observed = sum(1 for r in latest_with_wfh if r.z_score_wfh < -2.0) / len(latest_with_wfh)
        n = len(latest_with_wfh)
        prior_se = centre.benchmark_standard_error or 0.05
        observed_se = sqrt(max(observed * (1 - observed), 0.0001) / n)
        combined = max(sqrt(prior_se**2 + observed_se**2), 0.01)
        adjusted_prior = centre.benchmark_wasting_rate * 0.70  # provisional allowance for real improvement
        z = max(0.0, (adjusted_prior - observed) / combined)
        components["benchmark_fit"] = _clip(1 - (z - 1) / 2) if z > 1 else 1.0
        notes["benchmark_fit"] = (f"Observed WFH z<-2 share {observed:.0%}; contextual reference {centre.benchmark_wasting_rate:.0%}; "
                                  f"30% relative-improvement allowance; one-sided comparison z={z:.2f}. "
                                  "Use only age/population-aligned independently sourced priors; demo priors are synthetic.")
    else:
        components["benchmark_fit"] = None
        notes["benchmark_fit"] = "Not scored: no aligned external reference or fewer than 10 child-level WFH z-scores."

    components["timeliness"] = _clip(measured_children / enrolled) if enrolled else None
    notes["timeliness"] = f"{measured_children} of {enrolled} enrolled children had a measurement in the last 30 days."

    available = {key: value for key, value in components.items() if value is not None}
    available_weight = sum(WEIGHTS[key] for key in available)
    score = round(100 * sum(WEIGHTS[key] * float(value) for key, value in available.items()) / available_weight) if available else None

    p, h, v, b = (components.get(k) for k in ("plausibility", "digit_heaping", "velocity", "benchmark_fit"))
    possible_improvement = bool(b is not None and b < 0.5 and all(x is not None and x >= 0.8 for x in (p, h, v)))
    if score is None:
        status = "INSUFFICIENT_DATA"
        trigger = "No score available."
    elif possible_improvement:
        status = "POSSIBLE_REAL_IMPROVEMENT"
        trigger = "Low benchmark fit with otherwise clean data: no automatic centre re-measurement. Route to supportive independent verification."
    elif score >= 75:
        status = "ADEQUATE"
        trigger = "No DCS-triggered audit. Continue routine monitoring."
    elif score >= 60:
        status = "WATCH"
        trigger = "Review the component breakdown. A score below 60 must persist across two consecutive monthly snapshots to trigger a supportive audit."
    else:
        status = "REVIEW"
        trigger = "A monthly DCS below 60 is recorded. Apply the two-month rule unless this score is below 50 or a possible-improvement safeguard applies."

    return {
        "centre_id": centre.id, "centre_code": centre.code, "centre_name": centre.name,
        "district": centre.district, "block": centre.block, "score": score, "status": status,
        "measurement_count_90d": len(records), "measured_children_30d": measured_children,
        "enrolled_children": enrolled, "components": components, "component_notes": notes,
        "weights": WEIGHTS, "possible_real_improvement": possible_improvement,
        "trigger": trigger,
        "disclaimer": "DCS is a weighted data-quality index, not a probability of correctness or a clinical score. Component weights and thresholds are pilot assumptions requiring public-health expert calibration and independent re-measurement.",
    }


def record_monthly_snapshot(db: Session, centre: Centre, as_of: date | None = None) -> dict:
    as_of = as_of or date.today()
    month = as_of.strftime("%Y-%m")
    result = calculate_dcs(db, centre, as_of)
    row = db.query(DcsSnapshot).filter_by(centre_id=centre.id, snapshot_month=month).first()
    if not row:
        row = DcsSnapshot(centre_id=centre.id, snapshot_month=month, score=result["score"], status=result["status"],
                          components_json=json.dumps(result.get("components", {})), notes_json=json.dumps(result.get("component_notes", {})),
                          record_count=result["measurement_count_90d"])
        db.add(row)
    else:
        row.score = result["score"]
        row.status = result["status"]
        row.components_json = json.dumps(result.get("components", {}))
        row.notes_json = json.dumps(result.get("component_notes", {}))
        row.record_count = result["measurement_count_90d"]
    db.flush()

    previous_month = (as_of.replace(day=1) - timedelta(days=1)).strftime("%Y-%m")
    previous = db.query(DcsSnapshot).filter_by(
        centre_id=centre.id, snapshot_month=previous_month
    ).filter(DcsSnapshot.score.isnot(None)).first()
    low_two_months = bool(result["score"] is not None and result["score"] < 60 and previous and previous.score is not None and previous.score < 60)
    single_critical = bool(result["score"] is not None and result["score"] < 50)
    trigger = (low_two_months or single_critical) and not result.get("possible_real_improvement", False)
    result["monthly_trigger"] = trigger
    result["previous_month_score"] = previous.score if previous else None
    result["trigger_reason"] = (
        "Below 50 in one monthly snapshot." if single_critical else
        "Below 60 in two consecutive monthly snapshots." if low_two_months else
        "No automatic trigger; continue monitoring or supportive verification."
    )
    if trigger:
        result["status"] = "REMEASUREMENT_REVIEW"
        result["trigger"] = "Supportive supervisor re-measurement visit within 14 days. Low score triggers support, never worker penalty."
    db.commit()
    return result
