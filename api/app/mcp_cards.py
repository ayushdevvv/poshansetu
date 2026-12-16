"""Digital MCP card workflow: transient OCR, worker verification and scoped records."""

import json
import re
from collections import defaultdict, deque
from datetime import datetime
import time
from io import BytesIO
from uuid import uuid4

from starlette.concurrency import run_in_threadpool
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import get_db
from .models import Centre, DigitalMCPCard, Pregnancy, User
from .schemas import MCPCardIn
from .security import current_user
from .timeutils import utcnow
from .services import audit

router = APIRouter(prefix="/api/v1")
FIELD_ROLES = {"worker", "asha", "anm"}
MANAGER_ROLES = {"admin", "cdpo", "supervisor", "district_officer"}
from .mcp_reader import FIELDS, LANGUAGES, parse, read_image

ALLOWED_FIELDS = set(FIELDS)
OCR_ATTEMPTS: dict[str, deque] = defaultdict(deque)
OCR_WINDOW_SECONDS = 600
OCR_REQUEST_LIMIT = 12
MAX_IMAGE_BYTES = 8 * 1024 * 1024
OCR_MAX_SIDE = 2600
OCR_TIMEOUT_SECONDS = 170

# The same 23 Indian language choices exposed by the app's speech input menu.
# A language with an available Tesseract traineddata file uses its own model.
# The listed script fallbacks are explicitly disclosed to users and require
# closer human comparison; unsupported scripts cannot be reliably OCRed.
OCR_LANGUAGE_MAP = LANGUAGES
OCR_SCRIPT_FALLBACK_LANGUAGES = {"kok", "ks", "sd", "sat", "mni", "brx", "mai", "doi"}


def _scope(db: Session, user: User, centre_id: int) -> Centre:
    if user.role not in FIELD_ROLES | MANAGER_ROLES:
        raise HTTPException(403, "This account cannot access MCP cards.")
    from .main import ensure_centre_scope

    ensure_centre_scope(db, user, centre_id)
    centre = db.get(Centre, centre_id)
    if not centre:
        raise HTTPException(404, "Centre not found.")
    return centre


def _card_out(card: DigitalMCPCard, db: Session) -> dict:
    verifier = db.get(User, card.verified_by)
    creator = db.get(User, card.created_by)
    return {
        "id": card.id,
        "centre_id": card.centre_id,
        "centre_name": db.get(Centre, card.centre_id).name,
        "record_type": card.record_type,
        "card_number": card.card_number,
        "linked_pregnancy_id": card.linked_pregnancy_id,
        "data": json.loads(card.data_json or "{}"),
        "verified_fields": json.loads(card.verified_fields_json or "[]"),
        "verified_by": card.verified_by,
        "verified_by_name": verifier.full_name if verifier else "Field worker",
        "verified_at": card.verified_at.isoformat() if card.verified_at else None,
        "created_by_name": creator.full_name if creator else "",
        "created_at": card.created_at.isoformat() if card.created_at else None,
        "updated_at": card.updated_at.isoformat() if card.updated_at else None,
        "provenance": card.provenance,
    }


def _validated_payload(
    payload: MCPCardIn, db: Session, user: User
) -> tuple[dict, list[str]]:
    if user.role not in FIELD_ROLES:
        raise HTTPException(
            403, "A field-worker account must verify and save this card."
        )
    _scope(db, user, payload.centre_id)
    if user.centre_id and user.centre_id != payload.centre_id:
        raise HTTPException(403, "This centre is outside your assignment.")
    if payload.linked_pregnancy_id:
        pregnancy = db.get(Pregnancy, payload.linked_pregnancy_id)
        if not pregnancy or pregnancy.centre_id != payload.centre_id:
            raise HTTPException(422, "Select a pregnancy record from this centre.")
    cleaned: dict[str, str] = {}
    for key, raw in payload.data.items():
        if key not in ALLOWED_FIELDS:
            raise HTTPException(422, f"Unsupported MCP card field: {key}.")
        if not isinstance(raw, str):
            raise HTTPException(422, "MCP card values must be text.")
        value = raw.strip()
        if len(value) > 2000:
            raise HTTPException(422, "A card field is longer than 2,000 characters.")
        if value:
            cleaned[key] = value
    if not cleaned:
        raise HTTPException(422, "Enter at least one card detail before saving.")
    if len(cleaned.get("card_number", "")) > 80:
        raise HTTPException(422, "Card number must fit in 80 characters.")
    if not any(
        cleaned.get(k) for k in ("mother_name", "child_name", "card_number", "rch_id")
    ):
        raise HTTPException(422, "Enter a name, card number or RCH ID.")
    verified = sorted(set(payload.verified_fields))
    if any(key not in ALLOWED_FIELDS for key in verified):
        raise HTTPException(422, "The verification list contains an unsupported field.")
    missing = sorted(set(cleaned) - set(verified))
    if missing:
        raise HTTPException(
            422,
            {
                "message": "Review and confirm every populated field before saving.",
                "unverified_fields": missing,
            },
        )
    if not payload.worker_confirmed:
        raise HTTPException(
            422, "Confirm the worker verification statement before saving."
        )
    return cleaned, sorted(cleaned)


def _parse_suggestions(text: str) -> dict[str, str]:
    return parse(text)["suggestions"]


@router.get("/mcp-cards")
def list_mcp_cards(
    centre_id: int | None = None,
    record_type: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    if user.role not in FIELD_ROLES | MANAGER_ROLES:
        raise HTTPException(403, "This account cannot access MCP cards.")
    from .main import scoped_centre_ids

    query = select(DigitalMCPCard).order_by(DigitalMCPCard.updated_at.desc())
    allowed = scoped_centre_ids(db, user)
    if allowed is not None:
        query = query.where(DigitalMCPCard.centre_id.in_(allowed))
    if centre_id is not None:
        _scope(db, user, centre_id)
        query = query.where(DigitalMCPCard.centre_id == centre_id)
    if record_type:
        if record_type not in {"maternal", "child"}:
            raise HTTPException(422, "Choose a maternal or child record.")
        query = query.where(DigitalMCPCard.record_type == record_type)
    return [_card_out(card, db) for card in db.scalars(query.limit(500)).all()]


def _avoid_duplicate(db, payload, data, exclude=None):
    if not data.get("card_number"):
        return
    from sqlalchemy import func

    # Serialize same-centre writes on PostgreSQL. No destructive migration of earlier cards.
    db.execute(
        select(Centre.id).where(Centre.id == payload.centre_id).with_for_update()
    )
    existing = db.scalar(
        select(DigitalMCPCard.id).where(
            DigitalMCPCard.centre_id == payload.centre_id,
            DigitalMCPCard.record_type == payload.record_type,
            DigitalMCPCard.id != exclude,
            func.lower(DigitalMCPCard.card_number) == data["card_number"].lower(),
        )
    )
    if existing:
        raise HTTPException(
            409, "This card number already exists. Open the saved card to edit it."
        )


@router.post("/mcp-cards")
def create_mcp_card(
    payload: MCPCardIn,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    cleaned, verified = _validated_payload(payload, db, user)
    _avoid_duplicate(db, payload, cleaned)
    now = utcnow()
    card = DigitalMCPCard(
        id=str(uuid4()),
        centre_id=payload.centre_id,
        record_type=payload.record_type,
        card_number=cleaned.get("card_number"),
        linked_pregnancy_id=payload.linked_pregnancy_id,
        data_json=json.dumps(cleaned, ensure_ascii=False),
        verified_fields_json=json.dumps(verified),
        verified_by=user.id,
        verified_at=now,
        created_by=user.id,
        created_at=now,
        updated_at=now,
        provenance="field_entry",
    )
    db.add(card)
    audit(
        db,
        user.id,
        "digital_mcp_card_created",
        "digital_mcp_card",
        card.id,
        {"record_type": card.record_type, "centre_id": card.centre_id},
    )
    db.commit()
    db.refresh(card)
    return _card_out(card, db)


@router.patch("/mcp-cards/{card_id}")
def update_mcp_card(
    card_id: str,
    payload: MCPCardIn,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    cleaned, verified = _validated_payload(payload, db, user)
    card = db.get(DigitalMCPCard, card_id, with_for_update=True)
    if not card:
        raise HTTPException(404, "MCP card not found.")
    _scope(db, user, card.centre_id)
    if card.centre_id != payload.centre_id:
        raise HTTPException(403, "A card cannot be moved to another centre.")
    if (
        payload.expected_updated_at
        and card.updated_at.isoformat() != payload.expected_updated_at
    ):
        raise HTTPException(
            409, "A newer version exists. Reopen the saved card before editing."
        )
    _avoid_duplicate(db, payload, cleaned, card_id)
    card.record_type = payload.record_type
    card.card_number = cleaned.get("card_number")
    card.linked_pregnancy_id = payload.linked_pregnancy_id
    card.data_json = json.dumps(cleaned, ensure_ascii=False)
    card.verified_fields_json = json.dumps(verified)
    card.verified_by = user.id
    card.verified_at = utcnow()
    card.updated_at = utcnow()
    audit(
        db,
        user.id,
        "digital_mcp_card_updated",
        "digital_mcp_card",
        card.id,
        {"record_type": card.record_type, "centre_id": card.centre_id},
    )
    db.commit()
    db.refresh(card)
    return _card_out(card, db)


@router.post("/public/mcp-cards/extract")
@router.post("/mcp-cards/extract", include_in_schema=False)
async def extract_mcp_card(
    request: Request,
    record_type: str = Form(...),
    language: str = Form("auto"),
    image: UploadFile = File(...),
):
    """Run transient OCR for guests and signed-in users; never save the image or OCR result."""
    if record_type not in {"maternal", "child"}:
        raise HTTPException(422, "Choose a maternal or child card.")
    if language not in OCR_LANGUAGE_MAP:
        raise HTTPException(
            422,
            "Choose one of the supported Indian card languages or automatic selection.",
        )

    # Public OCR is intentionally separate from record access. A short per-client
    # limit protects CPU while allowing a guest demonstrator to scan without login.
    ip = request.client.host if request.client else "unknown"
    attempts = OCR_ATTEMPTS[ip]
    now = time.time()
    while attempts and attempts[0] < now - OCR_WINDOW_SECONDS:
        attempts.popleft()
    if len(attempts) >= OCR_REQUEST_LIMIT:
        raise HTTPException(429, "Too many card scans. Try again in a few minutes.")

    content_type = (image.content_type or "").lower()
    if content_type not in {"image/jpeg", "image/png", "image/webp", "image/tiff"}:
        raise HTTPException(415, "Upload a JPG, PNG, WEBP or TIFF card image.")
    raw = await image.read(MAX_IMAGE_BYTES + 1)
    if not raw or len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(413, "The image must be smaller than 8 MB.")

    attempts.append(now)
    preferred = OCR_LANGUAGE_MAP[language]
    try:
        text = await run_in_threadpool(
            read_image, raw, preferred, OCR_TIMEOUT_SECONDS, OCR_MAX_SIDE
        )
    except BlockingIOError:
        raise HTTPException(
            429, "Reader busy. Use on-device scanning or retry shortly."
        )
    except TimeoutError:
        raise HTTPException(
            504, "Reading timed out. Crop the page or scan on this device."
        )
    except RuntimeError:
        raise HTTPException(503, "Server reader unavailable. Use on-device scanning.")
    except Exception:
        raise HTTPException(422, "The uploaded file is not a readable image.")
    text = text[:40000]
    return {
        "record_type": record_type,
        **parse(text, record_type),
        "ocr_text": text,
        "language_packs": list(preferred),
        "language_mode": (
            "script_fallback"
            if language in OCR_SCRIPT_FALLBACK_LANGUAGES
            else "dedicated_pack"
        ),
        "requires_worker_review": True,
        "image_retained": False,
        "persistent": False,
    }
