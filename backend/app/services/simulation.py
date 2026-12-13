from __future__ import annotations

from math import ceil
from sqlalchemy.orm import Session

from ..models import ActionTask, Centre, Child
from .dcs import calculate_dcs, ACTIVE_STATUSES


def map_payload(db: Session) -> dict:
    centres = db.query(Centre).order_by(Centre.code).all()
    rows = []
    for centre in centres:
        dcs = calculate_dcs(db, centre)
        open_tasks = db.query(ActionTask).filter(ActionTask.centre_id == centre.id, ActionTask.status.in_(ACTIVE_STATUSES)).count()
        red_tasks = db.query(ActionTask).filter(ActionTask.centre_id == centre.id, ActionTask.tier == "RED", ActionTask.status.in_(ACTIVE_STATUSES)).count()
        rows.append({
            "id": centre.id, "code": centre.code, "name": centre.name, "block": centre.block,
            "district": centre.district, "x": centre.map_x, "y": centre.map_y,
            "dcs": dcs.get("score"), "dcs_status": dcs.get("status"),
            "open_tasks": open_tasks, "red_tasks": red_tasks,
            "nearest_facility_km": centre.nearest_facility_km,
            "facility_name": centre.facility_name,
            "enrolled_children": centre.enrolled_children,
        })
    facilities = [
        {"id": "FAC-01", "name": "Synthetic Community Health Facility", "x": -2, "y": 2, "capacity_per_day": 10},
        {"id": "FAC-02", "name": "Synthetic Primary Health Facility", "x": 9, "y": -6, "capacity_per_day": 8},
    ]
    return {
        "map_kind": "ABSTRACT_SYNTHETIC_BLOCK_MODEL",
        "centres": rows,
        "facilities": facilities,
        "roads": [[-14, -10, 14, -10], [-14, 0, 14, 0], [-14, 10, 14, 10], [-10, -12, -10, 12], [0, -12, 0, 12], [10, -12, 10, 12]],
        "notice": "All coordinates are abstract local scene coordinates generated for this prototype. They are not GPS coordinates, real villages or facility locations.",
    }


def run_scenario(db: Session, *, additional_supervisors: int = 0, additional_devices: int = 0,
                 field_hours_per_day: float = 4.0, facility_slots_per_day: int = 8,
                 simulation_days: int = 30) -> dict:
    """Illustrative service-capacity scenario, not a clinical or policy forecast.

    The model adds an explicit assumed monthly inflow so the demo can compare
    capacity against both existing and expected workload. All coefficients must
    be replaced with measured district operating data before real-world use.
    """
    centres = db.query(Centre).all()
    active = db.query(ActionTask).filter(ActionTask.status.in_(ACTIVE_STATUSES)).all()
    existing_open = len(active)
    existing_red = sum(1 for task in active if task.tier == "RED")
    overdue = sum(1 for task in active if task.status == "OVERDUE")
    children_count = db.query(Child).count()
    enrolled_total = sum(max(centre.enrolled_children, 0) for centre in centres)

    # Transparent demonstration assumption: 8% of enrolled profiles generate
    # a follow-up event per 30 days. This is not a measured incidence rate.
    projected_inflow = ceil(enrolled_total * 0.08 * simulation_days / 30) if enrolled_total else 0
    projected_red = ceil(projected_inflow * 0.25)
    total_demand = existing_open + projected_inflow
    red_demand = existing_red + projected_red
    amber_demand = max(0, total_demand - red_demand)

    base_worker_units = max(1, len(centres))  # one illustrative AWW field unit per synthetic centre
    proposed_worker_units = base_worker_units + additional_supervisors

    # Assumption: 0.08 priority visits per field unit per day for a four-hour block.
    baseline_visit_slots = max(0, int(base_worker_units * 0.08 * (field_hours_per_day / 4.0) * simulation_days))
    proposed_visit_slots = max(0, int(proposed_worker_units * 0.08 * (field_hours_per_day / 4.0) * simulation_days))

    # Device slots increase the number of centres that can complete a supportive
    # re-measurement audit during the simulation window.
    centre_dcs = [calculate_dcs(db, centre) for centre in centres]
    flagged_centres = sum(1 for item in centre_dcs if item.get("score") is not None and item.get("score", 100) < 75)
    projected_audit_demand = ceil(len(centres) * 0.25 * simulation_days / 30) if centres else 0
    audit_demand = min(len(centres), max(flagged_centres, projected_audit_demand))
    baseline_audit_slots = min(len(centres), max(1 if centres else 0, int(len(centres) * 0.15 * simulation_days / 30)))
    proposed_audit_slots = min(len(centres), baseline_audit_slots + int(additional_devices * 0.45 * simulation_days / 30))

    baseline_referral_capacity = max(0, int(facility_slots_per_day * simulation_days))
    proposed_referral_capacity = baseline_referral_capacity

    def estimate(visit_slots: int, audit_slots: int, referral_slots: int) -> dict:
        red_closed = min(red_demand, visit_slots, referral_slots)
        remaining_visits = max(0, visit_slots - red_closed)
        amber_closed = min(amber_demand, remaining_visits)
        closed = red_closed + amber_closed
        referral_pending = max(0, red_demand - referral_slots)
        # A case requiring a referral is not counted as closed until capacity is available.
        referral_adjusted_closed = max(0, closed - min(referral_pending, closed))
        remaining = max(0, total_demand - referral_adjusted_closed)
        return {
            "estimated_field_visits": min(visit_slots, total_demand),
            "estimated_cases_closed": min(referral_adjusted_closed, total_demand),
            "estimated_remaining_backlog": remaining,
            "estimated_red_referrals_completed": red_closed,
            "estimated_referrals_pending_capacity": referral_pending,
            "estimated_measurement_audits": min(audit_slots, audit_demand),
            "estimated_sla_closure_percent": round(100 * referral_adjusted_closed / total_demand) if total_demand else 100,
        }

    baseline = estimate(baseline_visit_slots, baseline_audit_slots, baseline_referral_capacity)
    proposed = estimate(proposed_visit_slots, proposed_audit_slots, proposed_referral_capacity)
    return {
        "scenario": {
            "additional_supervisors": additional_supervisors,
            "additional_measurement_devices": additional_devices,
            "field_hours_per_day": field_hours_per_day,
            "facility_slots_per_day": facility_slots_per_day,
            "simulation_days": simulation_days,
        },
        "baseline": baseline,
        "proposed": proposed,
        "context": {
            "centres": len(centres), "children": children_count, "enrolled_children": enrolled_total,
            "existing_open_cases": existing_open, "projected_new_cases": projected_inflow,
            "total_demand": total_demand, "red_cases": red_demand,
            "amber_cases": amber_demand, "overdue_cases": overdue,
            "base_worker_assumption": base_worker_units, "centres_requiring_audit": audit_demand,
        },
        "assumptions": [
            "This is an illustrative capacity-planning model, not a predictive public-health model.",
            "One baseline field-worker unit is assumed per synthetic centre; additional supervisors are treated as additional visit capacity.",
            "An 8% 30-day follow-up-event inflow per enrolled child and a 25% Red share are demo assumptions, not observed incidence or clinical rates.",
            "A four-hour field block is assumed to support 0.08 priority visits per day per worker unit; this coefficient requires local time-and-motion measurement.",
            "The model assumes a quarterly-equivalent sample audit demand of 25% of centres per 30 days; this is a demo planning assumption, not a government target.",
            "Each additional device provides limited re-measurement capacity; it does not create clinical capacity or guarantee a health outcome.",
            "Facility slots are applied as editable daily capacity; real referral completion also depends on distance, staffing, acceptance and transport.",
        ],
        "notice": "Scenario outputs are simulated estimates using the current synthetic case queue and editable assumptions. They are not guaranteed results or real district forecasts.",
    }
