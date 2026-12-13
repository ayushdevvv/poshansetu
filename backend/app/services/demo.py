from datetime import date, datetime, timedelta
import random
from calendar import monthrange
from sqlalchemy.orm import Session

from ..models import ActionTask, Centre, Child, DcsSnapshot, GrowthRecord
from .who_standards import reference_weight_for_wfa_z, validate_measurement

DATASET_VERSION = "NAVKALP-ORIGINAL-SYNTHETIC-2026.11"


def _month_end(year: int, month: int) -> date:
    return date(year, month, monthrange(year, month)[1])


def seed_demo_data(db: Session) -> None:
    if db.query(Centre).count() > 0:
        return

    rng = random.Random()  # entropy-seeded so each local install receives its own original synthetic dataset
    today = date.today()
    centre_specs = [
        ("AWC-OR-001", "Meadow Bloom Centre", "North Field Block", "Synthetic District Alpha", "Synthetic State", 24, 0.18, 0.045, -10, -5, 3.1),
        ("AWC-OR-002", "Riverstone Centre", "North Field Block", "Synthetic District Alpha", "Synthetic State", 24, 0.18, 0.045, -5, 1, 4.8),
        ("AWC-OR-003", "Sunrise Grove Centre", "East Ridge Block", "Synthetic District Alpha", "Synthetic State", 24, 0.17, 0.04, 2, 6, 2.7),
        ("AWC-OR-004", "Cedar Path Centre", "East Ridge Block", "Synthetic District Alpha", "Synthetic State", 24, 0.17, 0.04, 8, 1, 5.2),
        ("AWC-OR-005", "Little Orchard Centre", "South Meadow Block", "Synthetic District Beta", "Synthetic State", 24, 0.19, 0.045, -7, -7, 6.0),
        ("AWC-OR-006", "Bluebell Centre", "South Meadow Block", "Synthetic District Beta", "Synthetic State", 24, 0.19, 0.045, 0, -2, 3.8),
        ("AWC-OR-007", "Willow Creek Centre", "West Valley Block", "Synthetic District Beta", "Synthetic State", 24, 0.16, 0.04, 7, -4, 7.1),
        ("AWC-OR-008", "Golden Field Centre", "West Valley Block", "Synthetic District Beta", "Synthetic State", 24, 0.16, 0.04, 12, 4, 4.2),
    ]
    centres = []
    for idx, spec in enumerate(centre_specs):
        code, name, block, district, state, enrolled, prior, prior_se, map_x, map_y, distance = spec
        centre = Centre(
            code=code, name=name, block=block, district=district, state=state,
            enrolled_children=enrolled, benchmark_wasting_rate=prior,
            benchmark_standard_error=prior_se, measurement_resolution_kg=0.1,
            worker_code=f"AWW-{idx + 1:03d}", worker_name=f"AWW Demo {idx + 1:03d}",
            map_x=map_x, map_y=map_y, nearest_facility_km=distance,
            facility_name="Synthetic Community Health Facility",
        )
        centres.append(centre)
    db.add_all(centres)
    db.flush()

    all_children: list[Child] = []
    measurements_per_child = 13  # 15-day synthetic intervals; not a real-world weighing schedule.
    for centre_idx, centre in enumerate(centres):
        for j in range(24):
            child_num = centre_idx * 24 + j + 1
            age_months_now = rng.randint(4, 58)
            sex = "F" if j % 2 == 0 else "M"
            dob = today - timedelta(days=int(age_months_now * 30.4375))
            child = Child(
                pseudonym=f"PS-OR-{child_num:04d}", age_months=age_months_now,
                sex=sex, date_of_birth=dob, centre_id=centre.id,
                caregiver_language=("Hindi" if centre_idx >= 4 else "Marathi"),
                last_service_date=today - timedelta(days=rng.randint(2, 26)),
            )
            db.add(child)
            db.flush()
            all_children.append(child)

            base_z = rng.uniform(-1.75, 0.65)
            if centre_idx == 2:  # an intentionally improving, clean centre
                base_z = rng.uniform(-1.9, -0.9)
                trend_z_per_15d = 0.035
            elif centre_idx == 1:  # synthetic centre for data-quality audit demonstration
                base_z = rng.uniform(-1.6, -0.45)
                trend_z_per_15d = 0.003
            else:
                trend_z_per_15d = rng.uniform(-0.006, 0.009)

            for point in range(measurements_per_child):
                days_ago = (measurements_per_child - 1 - point) * 15
                measured_on = today - timedelta(days=days_ago)
                age_at_measurement = max(0.0, (measured_on - dob).days / 30.4375)
                z = max(-2.6, min(2.3, base_z + trend_z_per_15d * point + rng.gauss(0, 0.035)))
                ref_weight = reference_weight_for_wfa_z(age_at_measurement, sex, z)
                if ref_weight is None:
                    ref_weight = 6.8 + age_at_measurement * 0.19
                weight = ref_weight + rng.gauss(0, 0.055)
                resolution = 0.1
                if centre_idx == 1:
                    weight = round(weight * 2) / 2
                velocity_bad = False
                who_bad = False
                note = "Original synthetic record generated locally for prototype demonstration."
                # Deliberately seeded, clearly synthetic data-quality examples.
                if centre_idx == 1 and j in (2, 7, 15) and point in (5, 9):
                    weight += 1.55 if point == 9 else -1.25
                    velocity_bad = True
                    note += " Seeded synthetic gross-change example."
                if centre_idx == 1 and j in (4, 12) and point == 10:
                    who_bad = True
                    note += " Seeded synthetic WHO z-score plausibility example."
                # Age/sex-specific WFA z estimate is derived from the published rounded WHO field table.
                validation = validate_measurement(
                    age_months=age_at_measurement, sex=sex, weight_kg=weight,
                    z_score_wfa=(7.0 if who_bad else None),
                    z_score_wfh=(6.2 if who_bad else None),
                    height_cm=68 + age_at_measurement * 0.55,
                    measurement_position="recumbent" if age_at_measurement < 24 else "standing",
                )
                db.add(GrowthRecord(
                    child_id=child.id, measured_on=measured_on, weight_kg=round(weight, 2),
                    height_cm=round(68 + age_at_measurement * 0.55 + rng.uniform(-1.1, 1.1), 1),
                    measurement_position="recumbent" if age_at_measurement < 24 else "standing",
                    device_resolution_kg=resolution,
                    z_score_wfa=7.0 if who_bad else round(z, 2),
                    z_score_wfh=6.2 if who_bad else round(rng.uniform(-2.2, 0.1), 2),
                    who_implausible=who_bad, velocity_implausible=velocity_bad,
                    validation_json=__import__("json").dumps(validation),
                    who_reference_version="WHO WFA simplified field tables; 2026-11-26",
                    entered_by=centre.worker_name, note=note,
                ))

    db.flush()

    # A fully synthetic task and referral workflow, covering both admin and field-worker views.
    task_specs = [
        (all_children[2], "AMBER", "Confirm consecutive measurement pattern", "Review the recorded trend and verify measurement technique.", 5, "AWW + ASHA", "AWW Demo 001", "OPEN", "NOT_REQUIRED"),
        (all_children[28], "RED", "Clinical assessment requested", "Synthetic record carries a configured review flag. Arrange prompt assessment by an authorised health professional.", -2, "AWW + ANM", "AWW Demo 002", "IN_PROGRESS", "REFERRED"),
        (all_children[55], "AMBER", "Centre measurement audit", "Centre-level data-quality signals require a supportive re-measurement sample.", 3, "Supervisor", "Supervisor Demo 001", "OPEN", "NOT_REQUIRED"),
        (all_children[99], "AMBER", "Confirm follow-up record", "A follow-up record is missing from this synthetic case history.", -3, "AWW + ASHA", "AWW Demo 004", "OVERDUE", "NOT_REQUIRED"),
        (all_children[143], "RED", "Referral acknowledgement pending", "Referral has been recorded but facility acknowledgement is not yet present in this synthetic case.", 1, "AWW + ANM", "AWW Demo 006", "REFERRED", "REFERRED"),
        (all_children[181], "AMBER", "Routine measurement verification", "Supervisor review is required after a data quality flag.", 7, "Supervisor", "Supervisor Demo 001", "IN_PROGRESS", "NOT_REQUIRED"),
    ]
    for index, spec in enumerate(task_specs, start=1):
        child, tier, title, reason, due_in, role, owner, status, referral = spec
        centre = db.get(Centre, child.centre_id)
        db.add(ActionTask(
            case_code=f"PS-OR-CASE-{index:03d}", child_id=child.id, centre_id=child.centre_id,
            tier=tier, title=title, reason=reason, owner_role=role, owner_name=owner,
            due_date=today + timedelta(days=due_in), status=status, referral_status=referral,
            facility_name=centre.facility_name if referral == "REFERRED" else None,
            referral_reference=f"REF-OR-{index:03d}" if referral == "REFERRED" else None,
            referral_acknowledged_at=datetime.utcnow() - timedelta(days=1) if index == 2 else None,
            follow_up_due=today + timedelta(days=14) if referral == "REFERRED" else None,
            created_at=datetime.utcnow() - timedelta(days=(10 if index == 4 else 8 if index == 2 else 2)),
        ))

    db.commit()

    # Seed a small DCS timeline from prior synthetic months to make two-month trigger logic explorable.
    from .dcs import calculate_dcs
    months = []
    current = today.replace(day=1)
    for back in (3, 2, 1, 0):
        target_month = current.month - back
        target_year = current.year
        while target_month <= 0:
            target_month += 12
            target_year -= 1
        month_as_of = today if back == 0 else _month_end(target_year, target_month)
        months.append(month_as_of)
    for centre in centres:
        for as_of in months:
            result = calculate_dcs(db, centre, as_of)
            db.add(DcsSnapshot(
                centre_id=centre.id, snapshot_month=as_of.strftime("%Y-%m"), score=result.get("score"),
                status=result.get("status", "INSUFFICIENT_DATA"),
                components_json=__import__("json").dumps(result.get("components", {})),
                notes_json=__import__("json").dumps(result.get("component_notes", {})),
                record_count=result.get("measurement_count_90d", 0),
            ))
    db.commit()
