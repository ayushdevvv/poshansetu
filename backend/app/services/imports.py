from __future__ import annotations

import csv
import io
from datetime import date, datetime, timedelta
from typing import Any
from sqlalchemy.orm import Session

from ..models import Centre, Child, GrowthRecord
from .who_standards import validate_measurement

ALIASES = {
    "child_code": "pseudonym", "child_id": "pseudonym", "child_token": "pseudonym", "beneficiary_code": "pseudonym", "pseudonym": "pseudonym",
    "awc_code": "centre_code", "anganwadi_code": "centre_code", "center_code": "centre_code", "centre_code": "centre_code",
    "center_name": "centre_name", "awc_name": "centre_name", "anganwadi_name": "centre_name", "centre_name": "centre_name",
    "dob": "date_of_birth", "birth_date": "date_of_birth", "date_of_birth": "date_of_birth",
    "age": "age_months", "age_in_months": "age_months", "age_month": "age_months", "age_months": "age_months",
    "gender": "sex", "sex": "sex",
    "measurement_date": "measured_on", "date_of_measurement": "measured_on", "date": "measured_on", "measured_on": "measured_on",
    "weight": "weight_kg", "weight_kg": "weight_kg", "weightkg": "weight_kg",
    "height": "height_cm", "length": "height_cm", "height_cm": "height_cm", "length_cm": "height_cm",
    "position": "measurement_position", "measurement_position": "measurement_position",
    "wfa_z": "z_score_wfa", "zscore_wfa": "z_score_wfa", "z_score_wfa": "z_score_wfa",
    "wfh_z": "z_score_wfh", "whz": "z_score_wfh", "zscore_wfh": "z_score_wfh", "z_score_wfh": "z_score_wfh",
    "scale_resolution": "device_resolution_kg", "device_resolution_kg": "device_resolution_kg",
    "block": "block", "district": "district", "state": "state", "enrolled_children": "enrolled_children",
}
REQUIRED = {"pseudonym", "centre_code", "sex", "measured_on", "weight_kg"}


def _header(value: str) -> str:
    return "_".join((value or "").strip().lower().replace("-", " ").replace("/", " ").split())


def parse_csv_bytes(content: bytes) -> dict[str, Any]:
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = content.decode("latin-1")
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        return {"error": "CSV file has no header row.", "rows": [], "mapped_headers": {}, "missing_columns": sorted(REQUIRED)}
    mapped_headers = {name: ALIASES.get(_header(name)) for name in reader.fieldnames}
    present = {v for v in mapped_headers.values() if v}
    missing = sorted(REQUIRED - present)
    output = []
    errors = []
    for line_no, raw in enumerate(reader, start=2):
        row = {mapped_headers[key]: (value or "").strip() for key, value in raw.items() if key in mapped_headers and mapped_headers[key]}
        row_errors = []
        if not row.get("pseudonym"):
            row_errors.append("Missing pseudonymous child_code.")
        if not row.get("centre_code"):
            row_errors.append("Missing centre_code.")
        if row.get("sex", "").upper() not in {"M", "F", "MALE", "FEMALE"}:
            row_errors.append("sex must be M/F or Male/Female.")
        try:
            row["measured_on"] = date.fromisoformat(row.get("measured_on", "")).isoformat()
        except ValueError:
            row_errors.append("measured_on must use YYYY-MM-DD.")
        try:
            weight = float(row.get("weight_kg", ""))
            if not 0.5 <= weight <= 40:
                row_errors.append("weight_kg must be between 0.5 and 40.")
            row["weight_kg"] = weight
        except (ValueError, TypeError):
            row_errors.append("weight_kg must be numeric.")
        try:
            age = row.get("age_months")
            row["age_months"] = int(float(age)) if age else None
            if row["age_months"] is not None and not 0 <= row["age_months"] <= 60:
                row_errors.append("age_months must be between 0 and 60.")
        except ValueError:
            row_errors.append("age_months must be numeric.")
        for key in ("height_cm", "z_score_wfa", "z_score_wfh", "device_resolution_kg", "enrolled_children"):
            if row.get(key) not in (None, ""):
                try:
                    row[key] = float(row[key])
                except ValueError:
                    row_errors.append(f"{key} must be numeric.")
        if row.get("date_of_birth"):
            try:
                row["date_of_birth"] = date.fromisoformat(row["date_of_birth"]).isoformat()
            except ValueError:
                row_errors.append("date_of_birth must use YYYY-MM-DD.")
        row["sex"] = row.get("sex", "").upper()[0:1]
        row["line"] = line_no
        row["errors"] = row_errors
        if row_errors:
            errors.extend({"line": line_no, "message": error} for error in row_errors)
        output.append(row)
    return {"rows": output, "mapped_headers": mapped_headers, "missing_columns": missing, "errors": errors,
            "valid_rows": sum(1 for row in output if not row["errors"]), "total_rows": len(output)}


def preview_csv(content: bytes) -> dict[str, Any]:
    parsed = parse_csv_bytes(content)
    preview = [{k: v for k, v in row.items() if k not in {"errors"}} for row in parsed.get("rows", [])[:12]]
    parsed["preview"] = preview
    parsed.pop("rows", None)
    parsed["notice"] = "Import is local to this prototype database. Use only records you are authorised to process; remove direct identifiers before importing. Synthetic demo data is original and locally generated."
    return parsed


def commit_csv(db: Session, content: bytes) -> dict[str, Any]:
    parsed = parse_csv_bytes(content)
    if parsed.get("error"):
        return {"created_measurements": 0, "skipped_rows": 0, "children_touched": 0,
                "errors": [{"line": 1, "message": parsed["error"]}], "total_rows": 0,
                "notice": "No rows were imported."}
    if parsed["missing_columns"]:
        return {"created_measurements": 0, "skipped_rows": len(parsed["rows"]), "children_touched": 0,
                "errors": [{"line": 1, "message": f"Missing required mapped columns: {', '.join(parsed['missing_columns'])}"}],
                "total_rows": parsed["total_rows"], "notice": "No rows were imported because required columns are missing."}

    created = 0
    children_touched = 0
    skipped = 0
    errors = list(parsed["errors"])
    for row in parsed["rows"]:
        if row["errors"]:
            skipped += 1
            continue
        try:
            # A savepoint isolates a bad row without rolling back valid earlier rows.
            with db.begin_nested():
                centre = db.query(Centre).filter_by(code=row["centre_code"]).first()
                if not centre:
                    centre = Centre(
                        code=row["centre_code"], name=row.get("centre_name") or row["centre_code"],
                        block=row.get("block") or "Imported block", district=row.get("district") or "Imported district",
                        state=row.get("state") or "Imported state", enrolled_children=int(row.get("enrolled_children") or 0),
                        measurement_resolution_kg=float(row.get("device_resolution_kg") or 0.1),
                        worker_code="AWW-IMPORTED", worker_name="Imported field worker",
                        map_x=float((len(row["centre_code"]) * 7) % 25 - 12), map_y=float((len(row["centre_code"]) * 11) % 18 - 9),
                    )
                    db.add(centre)
                    db.flush()
                child = db.query(Child).filter_by(pseudonym=row["pseudonym"]).first()
                measured_on = date.fromisoformat(row["measured_on"])
                if not child:
                    dob = date.fromisoformat(row["date_of_birth"]) if row.get("date_of_birth") else None
                    age = row.get("age_months")
                    if dob is None and age is None:
                        raise ValueError("New child requires date_of_birth or age_months.")
                    if dob is None:
                        dob = measured_on - timedelta(days=int(age * 30.4375))
                    age_now = max(0, min(60, int((date.today() - dob).days / 30.4375)))
                    child = Child(pseudonym=row["pseudonym"], age_months=age_now, date_of_birth=dob,
                                  sex=row["sex"], centre_id=centre.id, caregiver_language="Hindi")
                    db.add(child)
                    db.flush()
                elif child.centre_id != centre.id:
                    raise ValueError("Child pseudonym is already assigned to a different centre.")

                existing = db.query(GrowthRecord).filter_by(child_id=child.id, measured_on=measured_on).first()
                if existing:
                    raise ValueError("Duplicate child/date record skipped.")

                age_at_measurement = max(0, (measured_on - child.date_of_birth).days / 30.4375) if child.date_of_birth else (row.get("age_months") or child.age_months)
                weight = float(row["weight_kg"])
                height = float(row["height_cm"]) if row.get("height_cm") not in (None, "") else None
                z_wfa = float(row["z_score_wfa"]) if row.get("z_score_wfa") not in (None, "") else None
                z_wfh = float(row["z_score_wfh"]) if row.get("z_score_wfh") not in (None, "") else None
                position = (row.get("measurement_position") or ("recumbent" if age_at_measurement < 24 else "standing")).lower()
                validation = validate_measurement(age_months=age_at_measurement, sex=child.sex, weight_kg=weight,
                                                  z_score_wfa=z_wfa, z_score_wfh=z_wfh,
                                                  height_cm=height, measurement_position=position)
                previous = db.query(GrowthRecord).filter(GrowthRecord.child_id == child.id, GrowthRecord.measured_on < measured_on).order_by(GrowthRecord.measured_on.desc()).first()
                velocity_bad = False
                if previous:
                    gap = max((measured_on - previous.measured_on).days, 1)
                    change = weight - previous.weight_kg
                    # Gross transcription screen only; never a clinical velocity threshold.
                    velocity_bad = abs(change) > max(1.25, 0.75 * gap / 30.0)
                record = GrowthRecord(
                    child_id=child.id, measured_on=measured_on, weight_kg=weight, height_cm=height,
                    measurement_position=position, device_resolution_kg=float(row.get("device_resolution_kg") or centre.measurement_resolution_kg),
                    z_score_wfa=z_wfa, z_score_wfh=z_wfh,
                    who_implausible=bool(validation["who_plausibility_review"]), velocity_implausible=velocity_bad,
                    validation_json=__import__("json").dumps(validation),
                    who_reference_version="WHO WFA simplified field tables; imported z-score plausibility bounds",
                    entered_by="CSV import", note="Imported via local PoshanSetu CSV ingestion.",
                )
                db.add(record)
                db.flush()
            created += 1
            children_touched += 1
        except Exception as exc:
            errors.append({"line": row.get("line", "?"), "message": f"Could not import row: {str(exc)[:180]}"})
            skipped += 1
    db.commit()
    return {"created_measurements": created, "skipped_rows": skipped, "children_touched": children_touched,
            "errors": errors[:100], "total_rows": parsed["total_rows"],
            "notice": "Rows were imported into the local prototype database. Confirm authorisation and privacy obligations before using any real records."}
