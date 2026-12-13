from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

DATA_PATH = Path(__file__).resolve().parents[1] / "data" / "who_wfa_simplified.json"


@lru_cache(maxsize=1)
def _tables() -> dict[str, Any]:
    return json.loads(DATA_PATH.read_text(encoding="utf-8"))


def metadata() -> dict[str, Any]:
    data = _tables()
    return {
        "reference": data["reference"],
        "source": data["source"],
        "retrieved": data["retrieved"],
        "age_range_months": [0, 60],
        "age_step_months": data["age_step_months"],
        "z_columns": data["z_columns"],
        "source_url_girls": data["source_url_girls"],
        "source_url_boys": data["source_url_boys"],
        "method": "Bilinear interpolation over WHO simplified field table values; values are rounded to 0.1 kg. Approximate field-reference estimate, not the WHO Anthro LMS algorithm.",
    }


def _interpolate(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def _age_row(sex: str, age_months: float) -> list[float] | None:
    data = _tables()
    key = "girls" if sex.upper() in {"F", "FEMALE", "GIRL"} else "boys" if sex.upper() in {"M", "MALE", "BOY"} else None
    if not key or age_months < 0 or age_months > 60:
        return None
    rows: list[list[float]] = data[key]
    lo_idx = min(int(age_months // 3), len(rows) - 1)
    hi_idx = min(lo_idx + 1, len(rows) - 1)
    lo, hi = rows[lo_idx], rows[hi_idx]
    lo_age, hi_age = lo[0], hi[0]
    if hi_age == lo_age:
        return lo[1:]
    t = (age_months - lo_age) / (hi_age - lo_age)
    return [_interpolate(lo[i], hi[i], t) for i in range(1, 8)]


def estimate_wfa_z(weight_kg: float, age_months: float, sex: str) -> dict[str, Any]:
    """Approximate weight-for-age z-score from official WHO simplified field tables.

    The source table is rounded to 0.1 kg and published at 3-month age intervals.
    We interpolate age and weight bands. This is suitable for prototype display and
    data-quality triage only; it must not replace WHO Anthro/LMS for clinical assessment.
    """
    refs = _age_row(sex, age_months)
    if refs is None:
        return {"available": False, "reason": "WHO simplified WFA table supports age 0–60 months and sex M/F."}
    z_cols = _tables()["z_columns"]
    if weight_kg < refs[0] or weight_kg > refs[-1]:
        return {
            "available": True,
            "within_simplified_table": False,
            "approx_z_score": None,
            "reference_weight_range_kg": [round(refs[0], 2), round(refs[-1], 2)],
            "flag": "OUTSIDE_SIMPLIFIED_TABLE_RANGE",
            "reason": "Measurement is outside the published -3 to +3 SD simplified field table range; obtain a full WHO Anthro/LMS calculation and human review. This is not, by itself, a data-error determination.",
        }
    for idx in range(len(refs) - 1):
        lower, upper = refs[idx], refs[idx + 1]
        if lower <= weight_kg <= upper:
            if upper == lower:
                z = float(z_cols[idx])
            else:
                z = z_cols[idx] + ((weight_kg - lower) / (upper - lower))
            return {
                "available": True,
                "within_simplified_table": True,
                "approx_z_score": round(float(z), 2),
                "reference_weight_range_kg": [round(refs[0], 2), round(refs[-1], 2)],
                "flag": "WITHIN_SIMPLIFIED_TABLE_RANGE",
                "reason": "Approximate WFA estimate interpolated from WHO simplified field tables; verify against WHO Anthro/LMS before clinical use.",
            }
    return {"available": False, "reason": "Unable to interpolate WHO WFA field table."}


def validate_measurement(
    *, age_months: float, sex: str, weight_kg: float,
    z_score_wfa: float | None = None, z_score_wfh: float | None = None,
    height_cm: float | None = None, measurement_position: str | None = None,
) -> dict[str, Any]:
    issues: list[dict[str, str]] = []
    estimates = estimate_wfa_z(weight_kg, age_months, sex)

    # WHO Anthro plausibility bounds for supplied/officially-calculated z-scores.
    # WFA: < -6 or > +5; WHZ: < -5 or > +5. These are data plausibility limits,
    # not malnutrition classifications.
    if z_score_wfa is not None and (z_score_wfa < -6 or z_score_wfa > 5):
        issues.append({"code": "WFA_OUTSIDE_WHO_PLAUSIBILITY_LIMIT", "severity": "REVIEW", "message": "Supplied weight-for-age z-score is outside WHO Anthro plausibility limits (-6 to +5). Verify age, sex, date and measurement; do not infer a diagnosis."})
    if z_score_wfh is not None and (z_score_wfh < -5 or z_score_wfh > 5):
        issues.append({"code": "WHZ_OUTSIDE_WHO_PLAUSIBILITY_LIMIT", "severity": "REVIEW", "message": "Supplied weight-for-length/height z-score is outside WHO Anthro plausibility limits (-5 to +5). Verify length/height position, units and measurement."})
    if not 0 < weight_kg <= 40:
        issues.append({"code": "WEIGHT_PHYSICAL_RANGE", "severity": "ERROR", "message": "Weight is outside the supported entry range for this under-five prototype; check units and transcription."})
    if height_cm is not None and not 30 <= height_cm <= 130:
        issues.append({"code": "HEIGHT_PHYSICAL_RANGE", "severity": "ERROR", "message": "Length/height is outside the supported entry range for this under-five prototype; check units and transcription."})
    if height_cm is not None and age_months < 24 and measurement_position == "standing":
        issues.append({"code": "POSITION_AGE_MISMATCH", "severity": "WARNING", "message": "For children under 24 months, WHO measurement protocol generally uses recumbent length; verify the recorded position and applicable correction."})
    if height_cm is not None and age_months >= 24 and measurement_position == "recumbent":
        issues.append({"code": "POSITION_AGE_MISMATCH", "severity": "WARNING", "message": "For children 24 months and older, WHO measurement protocol generally uses standing height; verify the recorded position and applicable correction."})

    return {
        "adapter": "WHO_CHILD_GROWTH_STANDARDS_FIELD_TABLE_ADAPTER",
        "reference_version": "WHO Child Growth Standards simplified field tables; retrieved 2026-11-26",
        "measurement_valid": not any(item["severity"] == "ERROR" for item in issues),
        "who_plausibility_review": any("WHO_PLAUSIBILITY_LIMIT" in item["code"] for item in issues),
        "issues": issues,
        "wfa_field_table": estimates,
        "supplied_z_scores_checked": {"wfa": z_score_wfa is not None, "wfh": z_score_wfh is not None},
        "disclaimer": "WHO WFA estimate is interpolated from rounded simplified field-table values. Full WHO Anthro/LMS calculation is required for clinical interpretation. Plausibility limits are not diagnostic cut-offs.",
    }


def reference_weight_for_wfa_z(age_months: float, sex: str, z_score: float) -> float | None:
    """Interpolate a rounded WHO field-table reference weight for synthetic data generation only."""
    refs = _age_row(sex, age_months)
    if refs is None or z_score < -3 or z_score > 3:
        return None
    z_columns = _tables()["z_columns"]
    for idx in range(len(z_columns) - 1):
        z0, z1 = z_columns[idx], z_columns[idx + 1]
        if z0 <= z_score <= z1:
            fraction = (z_score - z0) / (z1 - z0)
            return round(_interpolate(refs[idx], refs[idx + 1], fraction), 2)
    return round(refs[-1], 2)
