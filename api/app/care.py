"""Centre-scoped care ledger and replay-safe field commands."""

import hashlib
import json
import re
from datetime import date, datetime
from uuid import UUID
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .database import get_db
from .models import (
    User,
    Centre,
    Child,
    Measurement,
    Action,
    Referral,
    Pregnancy,
    CareEvent,
    SyncReceipt,
)
from .schemas import MeasurementIn, ReferralIn, ReferralUpdateIn, ActionUpdateIn
from .security import current_user
from .services import audit, record_measurement
from .timeutils import utcnow

router = APIRouter(prefix="/api/v1")
FIELD = {"asha", "anm", "worker"}
MANAGERS = {"admin", "cdpo", "supervisor", "district_officer"}
SERVICES = {
    "worker": {"nutrition", "follow_up"},
    "asha": {"home_visit", "follow_up"},
    "anm": {"immunisation", "review", "follow_up", "close"},
}
Owner = Literal["worker", "asha", "anm"]


def today():
    return datetime.now(ZoneInfo("Asia/Kolkata")).date()


class Registration(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    id: UUID
    centre_id: int
    code: str = Field(min_length=2, max_length=40, pattern=r"^[a-zA-Z0-9_-]+$")
    child_id: int | None = None
    registered_on: date
    expected_on: date
    assigned_to: Owner
    due: date
    note: str = Field(default="", max_length=500)


class Service(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    service: Literal[
        "nutrition", "immunisation", "home_visit", "review", "follow_up", "close"
    ]
    performed_on: date
    note: str = Field(min_length=2, max_length=500)
    assigned_to: Owner | None = None
    due: date | None = None
    child_id: int | None = None
    revision: int = Field(ge=1)


class Command(BaseModel):
    request_id: UUID
    path: str = Field(max_length=150)
    body: dict


def require(allowed):
    if not allowed:
        raise HTTPException(403, "This action is outside your assignment.")


def conflict(
    test, message="This record has changed. Review the latest version.", latest=None
):
    if test:
        raise HTTPException(
            409, {"message": message, "latest": latest} if latest else message
        )


def check(db, user, centre_id):
    from .main import ensure_centre_scope

    require(user.role in FIELD | MANAGERS)
    ensure_centre_scope(db, user, centre_id)
    centre = db.get(Centre, centre_id)
    if not centre:
        raise HTTPException(404, "Centre not found.")
    return centre


def validate_link(db, child_id, centre_id):
    if child_id is None:
        return
    child = db.get(Child, child_id)
    require(child and child.centre_id == centre_id and child.active)


def case_out(p):
    return {
        **{
            key: getattr(p, key)
            for key in (
                "id",
                "centre_id",
                "code",
                "child_id",
                "registered_on",
                "expected_on",
                "assigned_to",
                "due",
                "revision",
                "provenance",
            )
        },
        "events": [
            {
                key: getattr(e, key)
                for key in (
                    "role",
                    "service",
                    "performed_on",
                    "note",
                    "assigned_to",
                    "due",
                    "created_at",
                )
            }
            for e in p.events
        ],
    }


@router.get("/care")
def care_register(
    centre_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)
):
    from .main import referral_out

    c = check(db, user, centre_id)
    children = db.scalars(
        select(Child)
        .where(Child.centre_id == c.id, Child.active.is_(True))
        .order_by(Child.pseudonymous_id)
    )
    cases = db.scalars(
        select(Pregnancy)
        .where(Pregnancy.centre_id == c.id)
        .order_by(Pregnancy.due, Pregnancy.code)
    )
    referrals = db.scalars(
        select(Referral)
        .where(
            Referral.centre_id == c.id, Referral.status.notin_(["closed", "cancelled"])
        )
        .order_by(Referral.referred_on.desc())
    )
    return {
        "centre": c.name,
        "children": [
            {
                "id": x.id,
                "pseudonymous_id": x.pseudonymous_id,
                "provenance": x.provenance,
            }
            for x in children
        ],
        "records": [case_out(p) for p in cases],
        "referrals": [referral_out(r, db) for r in referrals],
    }


def register(db, user, b):
    require(user.role in FIELD | {"admin"})
    c = check(db, user, b.centre_id)
    validate_link(db, b.child_id, c.id)
    if (
        b.registered_on > today()
        or b.expected_on < b.registered_on
        or b.due < b.registered_on
    ):
        raise HTTPException(422, "Check the registration and follow-up dates.")
    conflict(
        db.scalar(
            select(Pregnancy.id).where(
                Pregnancy.centre_id == c.id, Pregnancy.code == b.code.upper()
            )
        )
        is not None,
        "This pregnancy reference already exists.",
    )
    p = Pregnancy(
        **b.model_dump(exclude={"id", "note", "code"}),
        id=str(b.id),
        code=b.code.upper(),
        provenance=(
            "synthetic_demo" if c.provenance == "synthetic_demo" else "field_entry"
        ),
    )
    p.events.append(
        CareEvent(
            author_id=user.id,
            role=user.role,
            service="registration",
            note=b.note,
            performed_on=b.registered_on,
            assigned_to=b.assigned_to,
            due=b.due,
        )
    )
    db.add(p)
    db.flush()
    audit(db, user.id, "registered", "pregnancy", p.id)
    return case_out(p)


def add_service(db, user, key, b):
    p = db.get(Pregnancy, key)
    if not p:
        raise HTTPException(404, "Pregnancy record not found.")
    check(db, user, p.centre_id)
    conflict(
        (not p.assigned_to and user.role != "admin") or p.revision != b.revision,
        latest={
            "code": p.code,
            "service": p.events[-1].service,
            "performed_on": p.events[-1].performed_on.isoformat(),
            "note": p.events[-1].note,
            "assigned_to": p.assigned_to,
            "due": p.due.isoformat() if p.due else None,
        },
    )
    require(
        user.role == "admin"
        or (user.role == p.assigned_to and b.service in SERVICES.get(user.role, set()))
    )
    if not p.registered_on <= b.performed_on <= today():
        raise HTTPException(422, "Check the service date.")
    if b.service == "close":
        if b.due or b.assigned_to:
            raise HTTPException(422, "A closed record cannot have a next visit.")
    elif not b.assigned_to or not b.due or b.due < b.performed_on:
        raise HTTPException(422, "Choose a team and follow-up date.")
    if b.child_id is not None:
        validate_link(db, b.child_id, p.centre_id)
        conflict(p.child_id and p.child_id != b.child_id)
    changed = db.execute(
        update(Pregnancy)
        .where(Pregnancy.id == key, Pregnancy.revision == b.revision)
        .values(
            revision=b.revision + 1,
            child_id=b.child_id or p.child_id,
            assigned_to=b.assigned_to,
            due=b.due,
        )
    )
    conflict(changed.rowcount != 1)
    p.events.append(
        CareEvent(
            author_id=user.id,
            role=user.role,
            **b.model_dump(exclude={"revision", "child_id"}),
        )
    )
    db.flush()
    audit(
        db,
        user.id,
        "service_recorded",
        "pregnancy",
        p.id,
        {"service": b.service, "revision": b.revision + 1},
    )
    return case_out(p)


def apply(db, user, path, body, queued=False):
    from .main import action_out, referral_out

    if path == "/care":
        return register(db, user, Registration.model_validate(body))
    if match := re.fullmatch(r"/care/([0-9a-f-]{36})/events", path):
        return add_service(db, user, match[1], Service.model_validate(body))
    if match := re.fullmatch(r"/worker/children/(\d+)/measurements", path):
        require(user.role in MANAGERS | {"worker"})
        child = db.get(Child, int(match[1]))
        if not child:
            raise HTTPException(404, "Child record not found.")
        check(db, user, child.centre_id)
        b = MeasurementIn.model_validate(body)
        if b.measurement_date > today() or b.measurement_date < child.birth_date:
            raise HTTPException(422, "Check the measurement date, weight and height.")
        existing = db.scalar(
            select(Measurement).where(
                Measurement.child_id == child.id,
                Measurement.measurement_date == b.measurement_date,
            )
        )
        if existing:
            conflict(
                True,
                "A measurement already exists for this date.",
                latest={
                    "measurement_date": existing.measurement_date.isoformat(),
                    "weight_kg": existing.weight_kg,
                    "height_cm": existing.height_cm,
                    "child_id": child.id,
                },
            )
        row = record_measurement(db, child, user.id, b.model_dump(mode="json"))
        return {
            "id": row.id,
            "child_id": row.child_id,
            "measurement_date": row.measurement_date,
            "weight_kg": row.weight_kg,
            "height_cm": row.height_cm,
            "provenance": row.provenance,
            "message": "Measurement saved",
        }
    if path == "/worker/referrals":
        require(user.role in FIELD | {"admin"})
        b = ReferralIn.model_validate(body)
        child = db.get(Child, b.child_id)
        if not child:
            raise HTTPException(404, "Child record not found.")
        check(db, user, child.centre_id)
        if not (
            1 <= len(b.facility_name.strip()) <= 180
            and 1 <= len(b.reason.strip()) <= 300
        ):
            raise HTTPException(422, "Enter a facility and reason.")
        r = Referral(
            **b.model_dump(), centre_id=child.centre_id, provenance="entered_by_worker"
        )
        db.add(r)
        db.flush()
        audit(db, user.id, "referral_created", "referral", r.id)
        return referral_out(r, db)
    match = re.fullmatch(r"/(worker|admin)/(actions|referrals)/(\d+)", path)
    if not match:
        raise HTTPException(422, "Unknown field action.")
    group, kind, key = match.groups()
    require(user.role in (MANAGERS if group == "admin" else FIELD | {"admin"}))
    model = Action if kind == "actions" else Referral
    row = db.get(model, int(key))
    if not row:
        raise HTTPException(404, "Record not found.")
    check(db, user, row.centre_id)
    if queued:
        conflict(
            body.get("expected_status") != row.status, latest={"status": row.status}
        )
    if model is Action:
        b = ActionUpdateIn.model_validate(body)
        require(
            user.role in MANAGERS
            or (user.role == row.owner_role and row.owner_user_id in (None, user.id))
        )
        if b.status not in {"open", "in_progress", "completed", "cancelled"}:
            raise HTTPException(422, "Invalid status.")
        require(b.status != "cancelled" or user.role in MANAGERS)
        if queued:
            conflict(
                body.get("expected_version") != row.updated_at.isoformat(),
                latest={"status": row.status},
            )
        changed = db.execute(
            update(Action)
            .where(Action.id == row.id, Action.updated_at == row.updated_at)
            .values(status=b.status, updated_at=utcnow())
        )
        conflict(changed.rowcount != 1)
        audit(db, user.id, "action_updated", "action", row.id, {"status": b.status})
        return action_out(row, db)
    b = ReferralUpdateIn.model_validate(body)
    next_status = {
        "referred": "acknowledged",
        "acknowledged": "follow_up",
        "follow_up": "closed",
    }
    if b.status == "closed" and len(b.outcome_note.strip()) < 5:
        raise HTTPException(
            422, "Add the verified follow-up outcome before closing this referral."
        )
    conflict(
        row.status not in next_status
        or (b.status != "cancelled" and next_status[row.status] != b.status),
        "Complete the previous referral stage first.",
    )
    if user.role == "asha":
        require(b.status == "follow_up")
    if user.role == "anm":
        require(b.status in {"acknowledged", "closed"})
    if b.status == "cancelled":
        require(user.role in MANAGERS)
    values = {"status": b.status, "outcome_note": b.outcome_note or row.outcome_note}
    if b.status != "cancelled":
        values[
            {
                "acknowledged": "acknowledged_at",
                "follow_up": "followup_at",
                "closed": "closed_at",
            }[b.status]
        ] = utcnow()
    changed = db.execute(
        update(Referral)
        .where(Referral.id == row.id, Referral.status == row.status)
        .values(**values)
    )
    conflict(changed.rowcount != 1)
    audit(db, user.id, "referral_updated", "referral", row.id, {"status": b.status})
    return referral_out(row, db)


def execute(db, user, path, body, request_id=None):
    # Receipt and mutation commit together, including when a response is lost.
    if request_id:
        key = (user.id, str(request_id))
        digest = hashlib.sha256(
            json.dumps([path, body], sort_keys=True).encode()
        ).hexdigest()

        def replay(receipt):
            conflict(receipt.digest != digest, "Request identifier already used.")
            return {"synced": True, "replayed": True}

        receipt = db.get(SyncReceipt, key)
        if receipt:
            return replay(receipt)
        db.add(SyncReceipt(user_id=user.id, request_id=key[1], digest=digest))
    try:
        db.flush()
        result = apply(db, user, path, body, request_id is not None)
        db.commit()
        return result
    except ValidationError:
        db.rollback()
        raise HTTPException(422, "Please check the entered information.")
    except IntegrityError:
        db.rollback()
        if request_id and (receipt := db.get(SyncReceipt, key)):
            return replay(receipt)
        raise HTTPException(409, "This record has changed. Review the latest version.")


@router.post("/sync")
def sync(
    cmd: Command, db: Session = Depends(get_db), user: User = Depends(current_user)
):
    return execute(db, user, cmd.path, cmd.body, cmd.request_id)


@router.post("/care")
def create(
    b: Registration, db: Session = Depends(get_db), user: User = Depends(current_user)
):
    return execute(db, user, "/care", b.model_dump(mode="json"))


@router.post("/care/{key}/events")
def append(
    key: UUID,
    b: Service,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    return execute(db, user, f"/care/{key}/events", b.model_dump(mode="json"))
