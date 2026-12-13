from __future__ import annotations

import csv
import io
import json
from datetime import date, datetime, timedelta
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import Response
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import ActionTask, Centre, Child, DcsSnapshot, ForecastSnapshot, GrowthRecord
from ..schemas import GrowthRecordCreate, ReferralUpdate, SimulationRequest, TaskStatusUpdate
from ..services.dcs import calculate_dcs, record_monthly_snapshot, ACTIVE_STATUSES
from ..services.demo import seed_demo_data, DATASET_VERSION
from ..services.forecast import build_forecast, forecast_calibration
from ..services.imports import preview_csv, commit_csv
from ..services.simulation import map_payload, run_scenario
from ..services.who_standards import metadata as who_metadata, validate_measurement

router = APIRouter(prefix="/api")


def _child_summary(db: Session, child: Child) -> dict:
    latest = max(child.growth_records, key=lambda r: r.measured_on, default=None)
    open_tasks = db.query(ActionTask).filter(ActionTask.child_id == child.id, ActionTask.status.in_(ACTIVE_STATUSES)).count()
    return {
        "id": child.id, "pseudonym": child.pseudonym, "age_months": max(0, min(60, int((date.today() - child.date_of_birth).days / 30.4375))) if child.date_of_birth else child.age_months,
        "sex": child.sex, "centre_id": child.centre_id, "centre_code": child.centre.code,
        "centre_name": child.centre.name, "district": child.centre.district,
        "latest_weight_kg": latest.weight_kg if latest else None,
        "latest_measured_on": latest.measured_on.isoformat() if latest else None,
        "z_score_wfh": latest.z_score_wfh if latest else None,
        "open_tasks": open_tasks,
    }


def _task_out(db: Session, task: ActionTask) -> dict:
    child = db.get(Child, task.child_id)
    centre = db.get(Centre, task.centre_id)
    return {
        "id": task.id, "case_code": task.case_code, "child_id": task.child_id,
        "child_pseudonym": child.pseudonym if child else "Unknown",
        "centre_name": centre.name if centre else "Unknown",
        "centre_code": centre.code if centre else "Unknown",
        "district": centre.district if centre else "Unknown",
        "tier": task.tier, "title": task.title, "reason": task.reason,
        "owner_role": task.owner_role, "owner_name": task.owner_name,
        "escalation_level": task.escalation_level, "escalated_to": task.escalated_to,
        "due_date": task.due_date.isoformat(), "status": task.status,
        "closure_note": task.closure_note, "referral_status": task.referral_status,
        "facility_name": task.facility_name, "referral_reference": task.referral_reference,
        "referral_acknowledged_at": task.referral_acknowledged_at.isoformat() if task.referral_acknowledged_at else None,
        "follow_up_due": task.follow_up_due.isoformat() if task.follow_up_due else None,
        "follow_up_note": task.follow_up_note,
    }


def _refresh_escalations(db: Session) -> None:
    today = date.today()
    changed = False
    for task in db.query(ActionTask).all():
        if task.status not in ACTIVE_STATUSES:
            continue
        elapsed = (today - task.created_at.date()).days if task.created_at else 0
        if task.due_date < today and task.status in {"OPEN", "IN_PROGRESS", "REFERRED"}:
            task.status = "OVERDUE"
            changed = True
        if elapsed >= 14:
            target, level = "District Officer", 3
        elif task.tier == "RED" and elapsed >= 7:
            target, level = "CDPO", 2
        elif task.tier == "AMBER" and elapsed >= 10:
            target, level = "Supervisor", 1
        else:
            target, level = None, 0
        if task.escalation_level != level or task.escalated_to != target:
            task.escalation_level, task.escalated_to = level, target
            changed = True
    if changed:
        db.commit()


@router.get("/health")
def health():
    return {"status": "ok", "service": "PoshanSetu API", "version": "0.3.0", "mode": "original-synthetic-demo"}


@router.get("/metadata")
def app_metadata():
    return {
        "product": "PoshanSetu", "dataset_version": DATASET_VERSION,
        "dataset_origin": "Original locally generated synthetic dataset; no real beneficiary records or copied public microdata.",
        "dataset_copied_from_public_microdata": False,
        "real_beneficiary_records_included": False,
        "dataset_generation": "Entropy-seeded local synthetic generator; each fresh empty local database receives a separately generated fictional dataset.",
        "demo_mode": settings.demo_mode,
        "role_switching_is_demo_only": True,
        "who_reference": who_metadata(),
    }


@router.get("/who/metadata")
def who_reference_metadata():
    return who_metadata()


@router.get("/overview")
def overview(db: Session = Depends(get_db)):
    _refresh_escalations(db)
    centres = db.query(Centre).order_by(Centre.district, Centre.name).all()
    children_count = db.query(Child).count()
    open_tasks = db.query(ActionTask).filter(ActionTask.status.in_(ACTIVE_STATUSES)).count()
    overdue = db.query(ActionTask).filter(ActionTask.status == "OVERDUE").count()
    alerts = db.query(ActionTask).filter(ActionTask.tier == "RED", ActionTask.status.in_(ACTIVE_STATUSES)).count()
    dcs_rows = [calculate_dcs(db, centre) for centre in centres]
    scores = [row["score"] for row in dcs_rows if row["score"] is not None]
    centre_rows = [{
        "id": row["centre_id"], "code": row["centre_code"], "name": row["centre_name"],
        "block": row.get("block"), "district": row.get("district"), "score": row["score"],
        "status": row["status"], "measured_children": row["measured_children_30d"],
        "enrolled_children": row["enrolled_children"],
    } for row in dcs_rows]
    return {
        "children_count": children_count, "centres_count": len(centres),
        "open_tasks": open_tasks, "red_alerts": alerts, "overdue_tasks": overdue,
        "average_dcs": round(sum(scores) / len(scores)) if scores else None,
        "centres": centre_rows,
        "dataset_version": DATASET_VERSION,
        "demo_notice": "All beneficiary records, measurements, centres, workers, facility positions and operational data are original synthetic demo data. No real child or government beneficiary data is included.",
    }


@router.get("/centres")
def list_centres(db: Session = Depends(get_db)):
    result = []
    for centre in db.query(Centre).order_by(Centre.district, Centre.name).all():
        dcs = calculate_dcs(db, centre)
        result.append({
            "id": centre.id, "code": centre.code, "name": centre.name, "block": centre.block,
            "district": centre.district, "state": centre.state, "enrolled_children": centre.enrolled_children,
            "worker_code": centre.worker_code, "worker_name": centre.worker_name,
            "dcs": dcs,
        })
    return result


@router.get("/centres/{centre_id}/trust")
def centre_trust(centre_id: int, db: Session = Depends(get_db)):
    centre = db.get(Centre, centre_id)
    if not centre:
        raise HTTPException(status_code=404, detail="Centre not found")
    return calculate_dcs(db, centre)


@router.get("/centres/{centre_id}/dcs-history")
def centre_dcs_history(centre_id: int, db: Session = Depends(get_db)):
    centre = db.get(Centre, centre_id)
    if not centre:
        raise HTTPException(status_code=404, detail="Centre not found")
    snapshots = db.query(DcsSnapshot).filter_by(centre_id=centre_id).order_by(DcsSnapshot.snapshot_month).all()
    return [{"month": s.snapshot_month, "score": s.score, "status": s.status,
             "components": json.loads(s.components_json or "{}"), "record_count": s.record_count} for s in snapshots]


@router.post("/dcs/snapshot")
def snapshot_dcs(db: Session = Depends(get_db)):
    results = [record_monthly_snapshot(db, centre) for centre in db.query(Centre).all()]
    return {"created_or_updated": len(results), "triggered_centres": [r["centre_code"] for r in results if r.get("monthly_trigger")], "results": results}


@router.get("/children")
def list_children(search: str | None = Query(default=None, max_length=80), centre_id: int | None = None,
                  limit: int = Query(default=500, ge=1, le=2000), db: Session = Depends(get_db)):
    query = db.query(Child).join(Centre)
    if search:
        query = query.filter(Child.pseudonym.ilike(f"%{search}%"))
    if centre_id:
        query = query.filter(Child.centre_id == centre_id)
    return [_child_summary(db, child) for child in query.order_by(Child.pseudonym).limit(limit).all()]


@router.get("/children/{child_id}")
def child_detail(child_id: int, db: Session = Depends(get_db)):
    child = db.get(Child, child_id)
    if not child:
        raise HTTPException(status_code=404, detail="Child not found")
    summary = _child_summary(db, child)
    records = db.query(GrowthRecord).filter_by(child_id=child.id).order_by(GrowthRecord.measured_on).all()
    summary["growth_records"] = [{
        "id": r.id, "measured_on": r.measured_on.isoformat(), "weight_kg": r.weight_kg,
        "height_cm": r.height_cm, "measurement_position": r.measurement_position,
        "z_score_wfa": r.z_score_wfa, "z_score_wfh": r.z_score_wfh,
        "who_implausible": r.who_implausible,
        "validation": json.loads(r.validation_json) if r.validation_json else None,
    } for r in records]
    summary["forecast"] = build_forecast(db, child)
    summary["disclaimer"] = "Pseudonymous synthetic demo profile unless loaded from an authorised local import. Not a clinical record."
    return summary


@router.get("/children/{child_id}/forecast")
def child_forecast(child_id: int, db: Session = Depends(get_db)):
    child = db.get(Child, child_id)
    if not child:
        raise HTTPException(status_code=404, detail="Child not found")
    return build_forecast(db, child)


@router.get("/forecast/calibration")
def forecast_evaluation(db: Session = Depends(get_db)):
    return forecast_calibration(db)


@router.post("/children/{child_id}/measurements", status_code=201)
def add_measurement(child_id: int, payload: GrowthRecordCreate, db: Session = Depends(get_db)):
    child = db.get(Child, child_id)
    if not child:
        raise HTTPException(status_code=404, detail="Child not found")
    existing = db.query(GrowthRecord).filter_by(child_id=child_id, measured_on=payload.measured_on).first()
    if existing:
        raise HTTPException(status_code=409, detail="A measurement already exists for this child on that date.")
    age_at_measurement = max(0, (payload.measured_on - child.date_of_birth).days / 30.4375) if child.date_of_birth else child.age_months
    position = payload.measurement_position or ("recumbent" if age_at_measurement < 24 else "standing")
    validation = validate_measurement(age_months=age_at_measurement, sex=child.sex, weight_kg=payload.weight_kg,
                                      z_score_wfa=payload.z_score_wfa, z_score_wfh=payload.z_score_wfh,
                                      height_cm=payload.height_cm, measurement_position=position)
    previous = db.query(GrowthRecord).filter(GrowthRecord.child_id == child.id, GrowthRecord.measured_on < payload.measured_on).order_by(GrowthRecord.measured_on.desc()).first()
    velocity_bad = False
    if previous:
        day_gap = max((payload.measured_on - previous.measured_on).days, 1)
        velocity_bad = abs(payload.weight_kg - previous.weight_kg) > max(1.25, 0.75 * day_gap / 30.0)
    record = GrowthRecord(
        child_id=child_id, measured_on=payload.measured_on, weight_kg=payload.weight_kg,
        height_cm=payload.height_cm, measurement_position=position,
        device_resolution_kg=payload.device_resolution_kg,
        z_score_wfa=payload.z_score_wfa, z_score_wfh=payload.z_score_wfh,
        who_implausible=bool(validation["who_plausibility_review"]), velocity_implausible=velocity_bad,
        validation_json=json.dumps(validation), who_reference_version="WHO WFA simplified field tables; 2026-11-26",
        entered_by=child.centre.worker_name, note="Recorded from local field-worker workspace.",
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return {"id": record.id, "message": "Measurement saved locally and checked by the WHO reference adapter.", "validation": validation,
            "velocity_review": velocity_bad, "note": "Any review flag requires qualified human verification; this app does not diagnose."}


@router.get("/tasks")
def list_tasks(status: str | None = None, centre_id: int | None = None, db: Session = Depends(get_db)):
    _refresh_escalations(db)
    query = db.query(ActionTask).order_by(ActionTask.due_date.asc())
    if status:
        query = query.filter(ActionTask.status == status.upper())
    if centre_id:
        query = query.filter(ActionTask.centre_id == centre_id)
    return [_task_out(db, task) for task in query.all()]


@router.patch("/tasks/{task_id}")
def update_task(task_id: int, payload: TaskStatusUpdate, db: Session = Depends(get_db)):
    task = db.get(ActionTask, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    if payload.status in {"COMPLETED", "VERIFIED"} and task.referral_status not in {"NOT_REQUIRED", "CLOSED"}:
        raise HTTPException(status_code=409, detail="Complete the referral acknowledgement and follow-up workflow before closing this case.")
    task.status = payload.status
    task.closure_note = payload.closure_note
    if payload.status in {"COMPLETED", "VERIFIED"}:
        task.closed_at = datetime.utcnow()
    db.commit()
    db.refresh(task)
    return _task_out(db, task)


@router.patch("/tasks/{task_id}/referral")
def update_referral(task_id: int, payload: ReferralUpdate, db: Session = Depends(get_db)):
    task = db.get(ActionTask, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Case not found")

    if payload.status in {"REFERRED", "ACKNOWLEDGED"} and (not payload.facility_name or not payload.referral_reference):
        raise HTTPException(status_code=422, detail="A facility name and referral reference are required before referral or acknowledgement.")
    if payload.status in {"FOLLOW_UP", "CLOSED"} and not task.referral_acknowledged_at:
        raise HTTPException(status_code=409, detail="The receiving facility must acknowledge the referral before follow-up can be recorded.")
    if payload.status == "FOLLOW_UP" and (not payload.follow_up_due or not payload.follow_up_note):
        raise HTTPException(status_code=422, detail="A follow-up due date and outcome note are required.")
    if payload.status == "CLOSED" and (not payload.follow_up_due or not payload.follow_up_note):
        raise HTTPException(status_code=422, detail="A completed follow-up due date and outcome note are required before closing the case.")

    task.referral_status = payload.status
    if payload.facility_name:
        task.facility_name = payload.facility_name
    if payload.referral_reference:
        task.referral_reference = payload.referral_reference
    if payload.follow_up_due:
        task.follow_up_due = payload.follow_up_due
    if payload.follow_up_note:
        task.follow_up_note = payload.follow_up_note
    if payload.status == "ACKNOWLEDGED":
        task.referral_acknowledged_at = datetime.utcnow()
        task.status = "REFERRED"
    if payload.status == "CLOSED":
        task.status = "VERIFIED"
        task.closed_at = datetime.utcnow()
        task.closure_note = payload.follow_up_note
    db.commit()
    db.refresh(task)
    return _task_out(db, task)


@router.post("/early-warning/scan")
def run_early_warning_scan(db: Session = Depends(get_db)):
    today = date.today()
    generated = []
    skipped = 0
    sequence = db.query(ActionTask).count() + 1
    centres = db.query(Centre).all()
    dcs_by_centre = {centre.id: record_monthly_snapshot(db, centre, today) for centre in centres}

    for centre in centres:
        dcs = dcs_by_centre[centre.id]
        if not dcs.get("monthly_trigger"):
            continue
        active_audit = db.query(ActionTask).filter(ActionTask.centre_id == centre.id,
            ActionTask.title == "Centre measurement verification", ActionTask.status.in_(ACTIVE_STATUSES)).first()
        if active_audit:
            continue
        anchor = db.query(Child).filter_by(centre_id=centre.id).first()
        if not anchor:
            continue
        task = ActionTask(
            case_code=f"PS-AUDIT-{centre.code}-{today:%y%m%d}-{sequence:04d}", child_id=anchor.id,
            centre_id=centre.id, tier="AMBER", title="Centre measurement verification",
            reason=f"Monthly DCS is {dcs['score']}/100 and meets the supportive two-month/critical threshold. Arrange targeted independent re-measurement. This is not a worker performance penalty.",
            owner_role="Supervisor", owner_name="Centre supervisor", due_date=today + timedelta(days=14), status="OPEN")
        db.add(task); sequence += 1; generated.append({"centre": centre.code, "tier": "AMBER", "title": task.title})

    for child in db.query(Child).all():
        history = db.query(GrowthRecord).filter_by(child_id=child.id).order_by(GrowthRecord.measured_on).all()
        if len(history) < 2 or db.query(ActionTask).filter(ActionTask.child_id == child.id, ActionTask.status.in_(ACTIVE_STATUSES)).first():
            skipped += 1; continue
        latest, previous = history[-1], history[-2]
        centre_dcs = dcs_by_centre[child.centre_id]
        if centre_dcs.get("score") is None or centre_dcs["score"] < 60:
            skipped += 1; continue
        reason = None; tier = "AMBER"; title = "Growth follow-up review"; owner_role = "AWW + ASHA"; due = 7
        if latest.who_implausible or latest.velocity_implausible:
            title = "Measurement verification"; owner_role = "Supervisor"; due = 2
            reason = "Latest record has an imported WHO plausibility review or gross-change screening flag; verify measurement and source data."
        elif latest.z_score_wfh is not None and latest.z_score_wfh < -3:
            tier = "RED"; title = "Prompt professional assessment requested"; owner_role = "AWW + ANM"; due = 3
            reason = "Recorded WFH z-score is below the configured review threshold; qualified health-professional assessment required. This is not a diagnosis."
        elif abs(latest.weight_kg - previous.weight_kg) <= 0.05:
            reason = "Two consecutive recorded weights are nearly unchanged; verify measurement technique and review services."
        if not reason:
            skipped += 1; continue
        task = ActionTask(case_code=f"PS-SCAN-{child.pseudonym}-{today:%y%m%d}-{sequence:04d}", child_id=child.id,
            centre_id=child.centre_id, tier=tier, title=title, reason=reason,
            owner_role=owner_role, owner_name=child.centre.worker_name, due_date=today + timedelta(days=due), status="OPEN")
        db.add(task); sequence += 1; generated.append({"child": child.pseudonym, "tier": tier, "title": title})
    db.commit()
    return {"generated_count": len(generated), "skipped_count": skipped, "generated": generated,
            "notice": "Original synthetic records and transparent review rules only. Not a clinical screening service or diagnosis."}


@router.get("/worker/dashboard")
def worker_dashboard(centre_id: int | None = None, db: Session = Depends(get_db)):
    centre = db.get(Centre, centre_id) if centre_id else db.query(Centre).order_by(Centre.code).first()
    if not centre:
        raise HTTPException(status_code=404, detail="Assigned centre not found")
    children = db.query(Child).filter_by(centre_id=centre.id).order_by(Child.pseudonym).all()
    tasks = db.query(ActionTask).filter(ActionTask.centre_id == centre.id).order_by(ActionTask.due_date).all()
    dcs = calculate_dcs(db, centre)
    return {
        "worker": {"code": centre.worker_code, "name": centre.worker_name, "role": "Anganwadi Worker (demo role)"},
        "centre": {"id": centre.id, "code": centre.code, "name": centre.name, "block": centre.block,
                   "district": centre.district, "enrolled_children": centre.enrolled_children},
        "dcs": dcs,
        "children": [_child_summary(db, child) for child in children],
        "tasks": [_task_out(db, task) for task in tasks],
        "notice": "This is a role-specific demonstration view. Role selection is not authentication or access control. All seeded records are original synthetic data.",
    }


@router.get("/imports/template.csv")
def import_template():
    text = "child_code,centre_code,centre_name,block,district,state,sex,date_of_birth,age_months,measured_on,weight_kg,height_cm,measurement_position,z_score_wfa,z_score_wfh,device_resolution_kg,enrolled_children\nPS-LOCAL-0001,AWC-LOCAL-001,Example Centre,Example Block,Example District,Example State,F,2024-01-15,34,2026-11-20,11.8,91.2,standing,,,,24\n"
    return Response(content=text, media_type="text/csv", headers={"Content-Disposition": "attachment; filename=poshansetu_import_template.csv"})


@router.post("/imports/preview")
async def import_preview(file: UploadFile = File(...)):
    content = await file.read()
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="CSV file exceeds 10 MB limit.")
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Upload a .csv file.")
    return preview_csv(content)


@router.post("/imports/commit")
async def import_commit(file: UploadFile = File(...), db: Session = Depends(get_db)):
    content = await file.read()
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="CSV file exceeds 10 MB limit.")
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Upload a .csv file.")
    return commit_csv(db, content)


@router.get("/simulation/map")
def simulation_map(db: Session = Depends(get_db)):
    return map_payload(db)


@router.post("/simulation/run")
def simulation_run(payload: SimulationRequest, db: Session = Depends(get_db)):
    return run_scenario(db, additional_supervisors=payload.additional_supervisors,
                        additional_devices=payload.additional_devices,
                        field_hours_per_day=payload.field_hours_per_day,
                        facility_slots_per_day=payload.facility_slots_per_day,
                        simulation_days=payload.simulation_days)


@router.post("/demo/reset")
def reset_demo(db: Session = Depends(get_db)):
    if not settings.demo_mode:
        raise HTTPException(status_code=404, detail="Not found")
    db.query(DcsSnapshot).delete(); db.query(ForecastSnapshot).delete()
    db.query(ActionTask).delete(); db.query(GrowthRecord).delete(); db.query(Child).delete(); db.query(Centre).delete()
    db.commit()
    seed_demo_data(db)
    return {"message": "Original synthetic dataset regenerated locally.", "dataset_version": DATASET_VERSION}
