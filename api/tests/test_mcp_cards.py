"""Digital MCP card permissions and explicit worker confirmation tests."""

from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.models import User, Centre
from app.security import create_access_token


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
        db.add(Centre(id=1, code="C1", name="Site 1", district="D1"))
        db.add(Centre(id=2, code="C2", name="Site 2", district="D2"))
        for role in ("admin", "worker", "anm", "asha", "district_officer"):
            user = User(
                role=role,
                centre_id=1 if role in ("worker", "anm", "asha") else None,
                email=role + "@mcp.test",
                password_hash="unused",
                full_name=role.title(),
                scope_district="D1",
            )
            db.add(user)
            db.flush()
            headers[role] = {"Authorization": "Bearer " + create_access_token(user)}
        db.commit()
    client = TestClient(app)

    def call(role, method, path, body=None, files=None, data=None):
        kwargs = {"headers": headers.get(role, {})}
        if body is not None:
            kwargs["json"] = body
        if files is not None:
            kwargs["files"] = files
        if data is not None:
            kwargs["data"] = data
        return client.request(method, "/api/v1" + path, **kwargs)

    try:
        yield call, factory
    finally:
        client.close()
        app.dependency_overrides.pop(get_db)
        engine.dispose()


def card_payload(**overrides):
    value = {
        "centre_id": 1,
        "record_type": "maternal",
        "data": {
            "mother_name": "Example Mother",
            "haemoglobin": "10.5",
            "blood_pressure": "110/70",
            "anc_visit_history": "2026-11-10 | ANC review | recorded",
        },
        "verified_fields": [
            "mother_name",
            "haemoglobin",
            "blood_pressure",
            "anc_visit_history",
        ],
        "worker_confirmed": True,
        "linked_pregnancy_id": None,
    }
    value.update(overrides)
    return value


def test_mcp_card_requires_field_worker_and_field_verification(world):
    call, _ = world
    payload = card_payload()
    assert call("anonymous", "POST", "/mcp-cards", payload).status_code == 401
    assert call("admin", "POST", "/mcp-cards", payload).status_code == 403

    unverified = card_payload(verified_fields=["mother_name", "haemoglobin"])
    response = call("worker", "POST", "/mcp-cards", unverified)
    assert response.status_code == 422
    assert "confirm" in response.text.lower()

    unconfirmed = card_payload(worker_confirmed=False)
    assert call("worker", "POST", "/mcp-cards", unconfirmed).status_code == 422


def test_mcp_card_create_list_and_edit(world):
    call, _ = world
    response = call("worker", "POST", "/mcp-cards", card_payload())
    assert response.status_code == 200, response.text
    saved = response.json()
    assert saved["record_type"] == "maternal"
    assert saved["data"]["haemoglobin"] == "10.5"
    assert set(saved["verified_fields"]) == {
        "mother_name",
        "haemoglobin",
        "blood_pressure",
        "anc_visit_history",
    }
    assert saved["verified_at"]

    assert len(call("worker", "GET", "/mcp-cards?centre_id=1").json()) == 1
    assert call("worker", "GET", "/mcp-cards?centre_id=2").status_code == 403

    edited = card_payload(
        data={"mother_name": "Example Mother", "haemoglobin": "11.0"},
        verified_fields=["mother_name", "haemoglobin"],
    )
    update = call("worker", "PATCH", "/mcp-cards/" + saved["id"], edited)
    assert update.status_code == 200, update.text
    assert update.json()["data"]["haemoglobin"] == "11.0"
    assert len(call("admin", "GET", "/mcp-cards?centre_id=1").json()) == 1


def test_mcp_card_rejects_unknown_fields_and_cross_centre_links(world):
    call, _ = world
    unknown = card_payload(
        data={"diagnosis": "not allowed"}, verified_fields=["diagnosis"]
    )
    assert call("worker", "POST", "/mcp-cards", unknown).status_code == 422
    outside = card_payload(centre_id=2)
    assert call("worker", "POST", "/mcp-cards", outside).status_code == 403


def test_ocr_suggestions_only_copy_explicit_label_values():
    from app.mcp_cards import _parse_suggestions

    extracted = _parse_suggestions(
        "MCP Card No: MH-1042\nMother Name: Savita Patil\nHb: 10.4\nBP: 120/80\nEDD: 18/02/2027"
    )
    assert extracted == {
        "card_number": "MH-1042",
        "mother_name": "Savita Patil",
        "haemoglobin": "10.4",
        "blood_pressure": "120/80",
        "edd": "18/02/2027",
    }
    assert "diagnosis" not in extracted


def test_guest_can_run_transient_ocr_without_login_or_centre(world, monkeypatch):
    from io import BytesIO
    from PIL import Image
    import pytesseract
    from app.mcp_cards import OCR_ATTEMPTS

    OCR_ATTEMPTS.clear()
    monkeypatch.setattr(
        pytesseract, "get_languages", lambda config="": ["eng", "hin", "mar"]
    )
    monkeypatch.setattr(
        pytesseract,
        "image_to_string",
        lambda picture, lang, config, timeout=None: "MCP Card No: MH-1042\nMother Name: Savita Patil\nHb: 10.4",
    )
    image = Image.new("RGB", (120, 80), "white")
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    buffer.seek(0)

    call, _ = world
    response = call(
        "anonymous",
        "POST",
        "/public/mcp-cards/extract",
        files={"image": ("card.png", buffer.getvalue(), "image/png")},
        data={"record_type": "maternal", "language": "eng"},
    )
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["suggestions"] == {
        "card_number": "MH-1042",
        "mother_name": "Savita Patil",
        "haemoglobin": "10.4",
    }
    assert payload["requires_worker_review"] is True
    assert payload["image_retained"] is False
    assert payload["persistent"] is False
    assert payload["language_mode"] == "dedicated_pack"


def test_mcp_ocr_catalog_covers_all_23_app_language_options():
    from app.mcp_cards import OCR_LANGUAGE_MAP, OCR_SCRIPT_FALLBACK_LANGUAGES

    language_codes = set(OCR_LANGUAGE_MAP) - {"auto"}
    assert len(language_codes) == 23
    assert OCR_SCRIPT_FALLBACK_LANGUAGES <= language_codes
    assert OCR_LANGUAGE_MAP["ben"] == ("ben",)
    assert OCR_LANGUAGE_MAP["kok"] == ("hin", "eng")
    assert OCR_LANGUAGE_MAP["mni"] == ("ben", "hin")


def test_script_fallback_ocr_returns_explicit_review_mode(world, monkeypatch):
    from io import BytesIO
    from PIL import Image
    import pytesseract
    from app.mcp_cards import OCR_ATTEMPTS

    OCR_ATTEMPTS.clear()
    monkeypatch.setattr(pytesseract, "get_languages", lambda config="": ["eng", "hin"])
    monkeypatch.setattr(
        pytesseract,
        "image_to_string",
        lambda picture, lang, config, timeout=None: "मां का नाम: सावित्री",
    )
    image = Image.new("RGB", (120, 80), "white")
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    buffer.seek(0)

    call, _ = world
    response = call(
        "anonymous",
        "POST",
        "/public/mcp-cards/extract",
        files={"image": ("card.png", buffer.getvalue(), "image/png")},
        data={"record_type": "maternal", "language": "kok"},
    )
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["language_packs"] == ["hin", "eng"]
    assert payload["language_mode"] == "script_fallback"
    assert payload["image_retained"] is False


def test_distinct_birth_dates_and_preserved_symbols():
    from app.mcp_reader import parse

    data = parse(
        "Mother Name: Example Mother | Mother DOB: 03/04/1999 Child DOB: 04/09/2025\nBlood group: B-\nWard note without a label"
    )
    assert data["suggestions"] == {
        "mother_name": "Example Mother",
        "mother_date_of_birth": "03/04/1999",
        "child_date_of_birth": "04/09/2025",
        "blood_group": "B-",
    }
    assert "lmp" in data["missing_fields"] and len(data["missing_fields"]) == 36
    assert "Ward note without a label" in data["unmatched_lines"]
    assert parse("DOB: 03/05/2025", "child")["suggestions"] == {
        "child_date_of_birth": "03/05/2025"
    }


def test_regional_text_and_conflicting_entries():
    from app.mcp_reader import parse

    result = parse(
        "आईचे नाव: सीमा\nमाता की आयु: २६\nबाळाचे नाव: ईशा\nBP: 112/75\nBP: 125/78\nBP: 112/75"
    )
    assert result["suggestions"] == {
        "mother_name": "सीमा",
        "mother_age": "26",
        "child_name": "ईशा",
    }
    assert result["conflicts"] == {"blood_pressure": ["112/75", "125/78"]}
    assert "blood_pressure" in result["missing_fields"]


def test_mcp_duplicate_number_and_stale_edits(world):
    call, _ = world
    data = card_payload(data={"card_number": "AB-989"}, verified_fields=["card_number"])
    path = "/mcp-cards"
    r = call("worker", "POST", path, data)
    assert r.status_code == 200, r.text
    other = card_payload(
        data={"card_number": "ab-989"}, verified_fields=["card_number"]
    )
    assert call("asha", "POST", path, other).status_code == 409
    edit = path + "/" + r.json()["id"]
    assert (
        call(
            "worker", "PATCH", edit, dict(data, expected_updated_at="2020-12-01")
        ).status_code
        == 409
    )
    assert (
        call(
            "worker",
            "PATCH",
            edit,
            dict(data, expected_updated_at=r.json()["updated_at"]),
        ).status_code
        == 200
    )


def test_mcp_bad_image_returns_actionable_error(world):
    call, _ = world
    for media, expected in [("image/jpeg", 422), ("text/plain", 415)]:
        r = call(
            "guest",
            "POST",
            "/public/mcp-cards/extract",
            files={"image": ("bad.jpg", b"broken", media)},
            data={"record_type": "maternal"},
        )
        assert r.status_code == expected


def test_real_server_ocr_without_system_binary(world, monkeypatch):
    import io, pytesseract
    from PIL import Image, ImageDraw, ImageFont

    pytest.importorskip("tesserocr")
    monkeypatch.setattr(pytesseract, "get_languages", lambda config="": [])
    canvas = Image.new("RGB", (1024, 400), "white")
    ImageDraw.Draw(canvas).multiline_text(
        (50, 45),
        "Mother Name: Savita Patil\nMother Age: 27\nBP: 120/80",
        fill="black",
        font=ImageFont.load_default(size=44),
        spacing=22,
    )
    buf = io.BytesIO()
    canvas.save(buf, format="PNG")
    call, _ = world
    r = call(
        "guest",
        "POST",
        "/public/mcp-cards/extract",
        files={"image": ("printed.png", buf.getvalue(), "image/png")},
        data={"record_type": "maternal", "language": "auto"},
    )
    assert r.status_code == 200, r.text
    result = r.json()
    assert result["suggestions"].get("mother_age") == "27", result
    assert result["suggestions"].get("blood_pressure") == "120/80", result
    assert not result["persistent"] and not result["image_retained"]
