"""Exercise the public API against an isolated database, including offline retries."""

from datetime import timedelta
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, func
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.models import User, Centre, Child, Referral, Action, Measurement, SyncReceipt
from app.security import create_access_token
from app.care import today
from app.simulation import field_trace, run_what_if

DAY = today().isoformat()
LATER = (today() + timedelta(days=90)).isoformat()


@pytest.fixture()
def world():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False, autoflush=False)

    def session():
        with factory() as db:
            yield db

    app.dependency_overrides[get_db] = session
    headers = {}
    with factory() as db:
        for i in (1, 2):
            db.add(Centre(id=i, code=f"C{i}", name=f"Site {i}", district=f"D{i}"))
            db.add(
                Child(
                    id=i,
                    pseudonymous_id=f"CH{i}",
                    centre_id=i,
                    birth_date=today() - timedelta(days=200),
                    sex="F",
                )
            )
        db.add(Action(id=1, child_id=1, centre_id=1, owner_role="worker", title="test"))
        for role in ("admin", "worker", "anm", "asha", "district_officer"):
            u = User(
                role=role,
                centre_id=1 if role in ("worker", "anm", "asha") else None,
                email=role + "@team.test",
                password_hash="unused",
                scope_district="D1",
            )
            db.add(u)
            db.flush()
            headers[role] = {"Authorization": "Bearer " + create_access_token(u)}
        db.commit()
    client = TestClient(app)

    def call(role, method, path, body=None):
        return client.request(
            method, "/api/v1" + path, headers=headers.get(role, {}), json=body
        )

    try:
        yield call, factory
    finally:
        client.close()
        app.dependency_overrides.pop(get_db)
        engine.dispose()


def registration(**extras):
    return dict(
        dict(
            id=str(uuid4()),
            code="CASE1",
            centre_id=1,
            registered_on=DAY,
            expected_on=LATER,
            child_id=1,
            assigned_to="asha",
            due=DAY,
        ),
        **extras,
    )


def event(rev, service, assigned):
    return dict(
        revision=rev,
        service=service,
        performed_on=DAY,
        note="Recorded at site",
        assigned_to=assigned,
        due=LATER if assigned else None,
    )


def command(path, body):
    return {"request_id": str(uuid4()), "path": path, "body": body}


def test_all_roles_and_handoff(world):
    call, _ = world
    p = registration()
    assert call("worker", "POST", "/care", p).status_code == 200
    url = "/care/" + p["id"] + "/events"
    for rev, (role, service, next_owner) in enumerate(
        [
            ("asha", "home_visit", "anm"),
            ("anm", "immunisation", "worker"),
            ("worker", "nutrition", "asha"),
            ("asha", "follow_up", "anm"),
            ("anm", "review", "anm"),
            ("anm", "close", None),
        ],
        1,
    ):
        data = event(rev, service, next_owner)
        res = call(role, "POST", "/sync", command(url, data))
        assert res.status_code == 200, res.text
        assert res.json()["revision"] == rev + 1
    record = call("admin", "GET", "/care?centre_id=1").json()["records"][0]
    assert record["assigned_to"] is None and record["due"] is None
    assert len(record["events"]) == 7 and record["child_id"] == 1
    assert call("anm", "POST", url, event(7, "review", "worker")).status_code == 409


def test_admin_can_reopen_completed_record_for_child_follow_up(world):
    call, _ = world
    p = registration()
    assert call("worker", "POST", "/care", p).status_code == 200
    url = "/care/" + p["id"] + "/events"
    handoff = call("asha", "POST", url, event(1, "home_visit", "anm"))
    assert handoff.status_code == 200, handoff.text
    closed = call("anm", "POST", url, event(2, "close", None))
    assert closed.status_code == 200, closed.text
    assert closed.json()["assigned_to"] is None

    reopened = call("admin", "POST", url, event(3, "follow_up", "asha"))
    assert reopened.status_code == 200, reopened.text
    assert reopened.json()["assigned_to"] == "asha"
    assert reopened.json()["revision"] == 4


def test_scope_and_capabilities(world):
    call, _ = world
    assert call("anonymous", "GET", "/care?centre_id=1").status_code == 401
    for role in ("asha", "worker", "anm", "district_officer"):
        assert call(role, "GET", "/care?centre_id=2").status_code == 403
        assert (
            call(
                role, "POST", "/care", registration(centre_id=2, child_id=2)
            ).status_code
            == 403
        )
        assert call(role, "POST", "/care", registration(child_id=2)).status_code == 403
        assert (
            call(
                role,
                "POST",
                "/sync",
                command(
                    "/worker/children/2/measurements",
                    dict(weight_kg=7, measurement_date=DAY),
                ),
            ).status_code
            == 403
        )
    assert call("asha", "GET", "/admin/overview").status_code == 403
    assert call("anm", "GET", "/worker/overview").status_code == 403
    assert call("asha", "POST", "/sync", command("/admin/users", {})).status_code == 422
    p = registration()
    assert call("asha", "POST", "/care", p).status_code == 200
    for role in ("asha", "anm", "worker"):
        assert (
            call(
                role,
                "POST",
                "/care/" + p["id"] + "/events",
                event(1, "immunisation", "asha"),
            ).status_code
            == 403
        )
    account = {
        "email": "new@local.test",
        "full_name": "A",
        "role": "asha",
        "password": "unique-test-example",
    }
    assert call("admin", "POST", "/admin/users", account).status_code == 422
    assert (
        call("admin", "POST", "/admin/users", {**account, "centre_id": 1}).status_code
        == 200
    )


def test_atomic_replay_and_version_conflict(world):
    call, dbfactory = world
    p = registration()
    req = command("/care", p)
    assert call("asha", "POST", "/sync", req).status_code == 200
    assert call("asha", "POST", "/sync", req).json()["replayed"]
    assert (
        call(
            "asha", "POST", "/sync", {**req, "body": registration(code="DIFFERENT")}
        ).status_code
        == 409
    )
    req = command("/care/" + p["id"] + "/events", event(1, "home_visit", "anm"))
    assert call("asha", "POST", "/sync", req).status_code == 200
    assert call("asha", "POST", "/sync", req).json()["replayed"]
    stale = command(req["path"], event(1, "home_visit", "worker"))
    assert call("asha", "POST", "/sync", stale).status_code == 409
    current = call("anm", "GET", "/care?centre_id=1").json()["records"][0]
    assert (
        current["assigned_to"] == "anm"
        and current["revision"] == 2
        and len(current["events"]) == 2
    )
    with dbfactory() as db:
        assert db.scalar(select(func.count(SyncReceipt.user_id))) == 2


def test_measurements_and_tasks(world):
    call, dbfactory = world
    req = command(
        "/worker/children/1/measurements", dict(measurement_date=DAY, weight_kg=8.45)
    )
    assert call("worker", "POST", "/sync", req).status_code == 200
    assert call("worker", "POST", "/sync", req).json()["replayed"]
    assert (
        call("worker", "POST", "/sync", command(req["path"], req["body"])).status_code
        == 409
    )
    with dbfactory() as db:
        assert db.scalar(select(func.count(Measurement.id))) == 1
    a = call("worker", "GET", "/worker/overview").json()["actions"][0]
    req = command(
        "/worker/actions/1",
        {
            "status": "completed",
            "expected_status": a["status"],
            "expected_version": a["version"],
        },
    )
    assert call("worker", "POST", "/sync", req).status_code == 200
    assert (
        call("worker", "POST", "/sync", command(req["path"], req["body"])).status_code
        == 409
    )


def test_referral_stages(world):
    call, dbfactory = world
    req = command(
        "/worker/referrals",
        {"child_id": 1, "facility_name": "Site A", "reason": "testing"},
    )
    assert call("worker", "POST", "/sync", req).status_code == 200
    assert call("worker", "POST", "/sync", req).json()["replayed"]
    url = "/worker/referrals/1"
    assert (
        call(
            "anm", "PATCH", url, {"status": "closed", "outcome_note": "Verified"}
        ).status_code
        == 409
    )
    assert call("asha", "PATCH", url, {"status": "acknowledged"}).status_code == 403
    last = "referred"
    for role, status in [
        ("anm", "acknowledged"),
        ("asha", "follow_up"),
        ("anm", "closed"),
    ]:
        body = {"expected_status": last, "status": status, "outcome_note": "Verified"}
        assert call(role, "POST", "/sync", command(url, body)).status_code == 200
        last = status
    with dbfactory() as db:
        assert db.scalar(select(func.count(Referral.id))) == 1
        ref = db.get(Referral, 1)
        assert ref.acknowledged_at and ref.followup_at and ref.closed_at


def test_trace_uses_simulation_clock_and_resource_capacity():
    payload = {
        "workers": 1,
        "alerts_per_day": 16,
        "round_trip_travel_hours": 2,
        "visit_duration_hours": 0.75,
        "horizon_days": 1,
    }
    events = field_trace(payload)["events"]
    assert events == run_what_if(payload, 1)["playback"][1]["events"]
    assert len([e for e in events if e["phase"] == "waiting"]) == 16
    last = 0
    for i in range(1, 17):
        route = [e for e in events if e["case"] == i and e["worker"] == 0]
        assert [e["phase"] for e in route] == [
            "outbound",
            "visit",
            "returning",
            "available",
        ]
        times = [e["time"] for e in route]
        assert times[0] >= last
        assert [b - a for a, b in zip(times, times[1:])] == pytest.approx(
            [1, 0.75, 1], abs=0.00002
        )
        last = times[-1]


@pytest.mark.parametrize("role", ["asha", "anm"])
def test_report_scope_cannot_be_changed_by_query(world, role):
    call, factory = world
    result = call(role, "GET", "/worker/reports?centre_id=2")
    assert result.status_code == 200
    data = result.json()
    assert data["centre"]["id"] == 1
    assert [child["id"] for child in data["children"]] == [1]
    assert data["actions"] == []
    assert call(role, "GET", "/worker/overview").status_code == 403
    assert call(role, "GET", "/admin/overview").status_code == 403


def test_generated_forecast_at_last_centre(world):
    call, _ = world
    body = {
        "measurements": [
            {
                "date": (today() - timedelta(days=days)).isoformat(),
                "weight_kg": 8.1 + i / 10,
                "height_cm": 76,
            }
            for i, days in enumerate([60, 30, 0])
        ]
    }
    route = "/public/demo-forecast/"
    old = call(None, "POST", route + "50019", body)
    assert old.status_code == 422 and "two years" in old.json()["detail"]
    assert call(None, "POST", route + "50100", body).status_code == 404
    assert call(None, "POST", route + "50020", body).status_code == 404
