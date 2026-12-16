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
ALLOWED_FIELDS = {
    "card_number", "mother_name", "mother_date_of_birth", "mother_age",
    "blood_group", "gravida", "para", "lmp", "edd", "haemoglobin",
    "blood_pressure", "anc_visit_history", "child_name", "child_date_of_birth",
    "child_sex", "birth_weight", "birth_details", "breastfeeding_guidance",
    "immunisation_history", "nutrition_services", "follow_up_records",
}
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
OCR_LANGUAGE_MAP = {
    "auto": ("eng", "hin", "mar"),
    "eng": ("eng",),
    "hin": ("hin",),
    "ben": ("ben",),
    "guj": ("guj",),
    "kan": ("kan",),
    "mal": ("mal",),
    "mar": ("mar",),
    "ori": ("ori",),
    "pan": ("pan",),
    "tam": ("tam",),
    "tel": ("tel",),
    "asm": ("asm",),
    "urd": ("urd",),
    "nep": ("nep",),
    "san": ("san",),
    "kok": ("hin", "eng"),       # Devanagari / Roman script
    "ks": ("urd", "hin"),        # Perso-Arabic / Devanagari script
    "sd": ("urd", "hin"),        # Perso-Arabic / Devanagari script
    "sat": ("ben", "ori"),       # Bengali / Odia script; Ol Chiki is not bundled
    "mni": ("ben", "hin"),       # Bengali script; Meitei Mayek is not bundled
    "brx": ("hin",),             # Devanagari script
    "mai": ("hin",),             # Devanagari script
    "doi": ("hin",),             # Devanagari script
}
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


def _validated_payload(payload: MCPCardIn, db: Session, user: User) -> tuple[dict, list[str]]:
    if user.role not in FIELD_ROLES:
        raise HTTPException(403, "A field-worker account must verify and save this card.")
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
        raise HTTPException(422, "Confirm the worker verification statement before saving.")
    return cleaned, verified


def _parse_suggestions(text: str) -> dict[str, str]:
    """Only copy values appearing beside explicit labels; never infer clinical values."""
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    patterns = {
        "card_number": [r"(?:mcp\s*(?:card)?\s*(?:no\.?|number|id)|card\s*(?:no\.?|number))\s*[:#\-]?\s*([A-Z0-9][A-Z0-9\-/]{2,39})"],
        "mother_name": [r"(?:mother(?:'s)?\s*name|name\s*of\s*mother|माता\s*का\s*नाम|आईचे\s*नाव)\s*[:\-]?\s*(.{2,70})"],
        "child_name": [r"(?:child(?:'s)?\s*name|baby\s*name|बालक\s*का\s*नाम|बाळाचे\s*नाव)\s*[:\-]?\s*(.{2,70})"],
        "mother_date_of_birth": [r"(?:mother\s*(?:dob|date\s*of\s*birth)|माता\s*जन्म\s*तिथि)\s*[:\-]?\s*([0-3]?\d[./-][01]?\d[./-](?:\d{4}|\d{2}))"],
        "child_date_of_birth": [r"(?:child\s*(?:dob|date\s*of\s*birth)|date\s*of\s*birth|जन्म\s*तिथि|जन्म\s*दिनांक)\s*[:\-]?\s*([0-3]?\d[./-][01]?\d[./-](?:\d{4}|\d{2}))"],
        "lmp": [r"(?:lmp|last\s*menstrual\s*period)\s*[:\-]?\s*([0-3]?\d[./-][01]?\d[./-](?:\d{4}|\d{2}))"],
        "edd": [r"(?:edd|expected\s*(?:date|date\s*of)?\s*delivery)\s*[:\-]?\s*([0-3]?\d[./-][01]?\d[./-](?:\d{4}|\d{2}))"],
        "haemoglobin": [r"(?:hb|haemoglobin|hemoglobin)\s*[:\-]?\s*(\d{1,2}(?:\.\d{1,2})?)"],
        "blood_pressure": [r"(?:bp|blood\s*pressure)\s*[:\-]?\s*(\d{2,3}\s*/\s*\d{2,3})"],
        "birth_weight": [r"(?:birth\s*weight|जन्म\s*वजन)\s*[:\-]?\s*(\d(?:\.\d{1,2})?)\s*(?:kg|kgs)?"],
        "blood_group": [r"(?:blood\s*group|blood\s*grp)\s*[:\-]?\s*(A\s*\+|A\s*-|B\s*\+|B\s*-|AB\s*\+|AB\s*-|O\s*\+|O\s*-)"]
    }
    result: dict[str, str] = {}
    for key, expressions in patterns.items():
        for line in lines:
            for expression in expressions:
                match = re.search(expression, line, flags=re.IGNORECASE)
                if match:
                    value = re.sub(r"\s{2,}", " ", match.group(1)).strip(" .,:;-\t")
                    if value:
                        result[key] = value[:200]
                        break
            if key in result:
                break
    return result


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


@router.post("/mcp-cards")
def create_mcp_card(
    payload: MCPCardIn,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    cleaned, verified = _validated_payload(payload, db, user)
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
    audit(db, user.id, "digital_mcp_card_created", "digital_mcp_card", card.id,
          {"record_type": card.record_type, "centre_id": card.centre_id})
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
    card = db.get(DigitalMCPCard, card_id)
    if not card:
        raise HTTPException(404, "MCP card not found.")
    _scope(db, user, card.centre_id)
    if card.centre_id != payload.centre_id:
        raise HTTPException(403, "A card cannot be moved to another centre.")
    card.record_type = payload.record_type
    card.card_number = cleaned.get("card_number")
    card.linked_pregnancy_id = payload.linked_pregnancy_id
    card.data_json = json.dumps(cleaned, ensure_ascii=False)
    card.verified_fields_json = json.dumps(verified)
    card.verified_by = user.id
    card.verified_at = utcnow()
    card.updated_at = utcnow()
    audit(db, user.id, "digital_mcp_card_updated", "digital_mcp_card", card.id,
          {"record_type": card.record_type, "centre_id": card.centre_id})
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
        raise HTTPException(422, "Choose one of the supported Indian card languages or automatic selection.")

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

    try:
        from PIL import Image, ImageOps
        import pytesseract
        picture = Image.open(BytesIO(raw))
        picture.verify()
        picture = Image.open(BytesIO(raw))
        picture = ImageOps.exif_transpose(picture).convert("RGB")
        if picture.width > 7000 or picture.height > 7000 or picture.width * picture.height > 30_000_000:
            raise ValueError("Image dimensions are too large.")
    except ImportError:
        raise HTTPException(503, "Card extraction is not configured on this server. Use manual entry or contact the administrator.")
    except Exception:
        raise HTTPException(422, "The uploaded file is not a readable image.")

    # Count only an image that passed validation. OCR itself is performed in
    # memory and the original bytes are discarded when the request completes.
    attempts.append(now)
    try:
        available = set(pytesseract.get_languages(config=""))
        preferred = [code for code in OCR_LANGUAGE_MAP[language] if code in available]
        if not preferred:
            names = {
                "eng": "English", "hin": "Hindi", "ben": "Bengali", "guj": "Gujarati",
                "kan": "Kannada", "mal": "Malayalam", "mar": "Marathi", "ori": "Odia",
                "pan": "Punjabi", "tam": "Tamil", "tel": "Telugu", "asm": "Assamese",
                "urd": "Urdu", "nep": "Nepali", "san": "Sanskrit",
            }
            requested = ", ".join(names[c] for c in OCR_LANGUAGE_MAP[language])
            raise HTTPException(503, f"The requested OCR language pack is not installed: {requested}.")
        # Phone photos are often 12 MP or more; OCR accuracy does not improve past this size and it is much slower.
        if max(picture.size) > OCR_MAX_SIDE:
            picture.thumbnail((OCR_MAX_SIDE, OCR_MAX_SIDE))
        # Tesseract is CPU-bound: run it in a worker thread so the API keeps answering other requests,
        # and stop it just before the 3 minute client limit.
        text = await run_in_threadpool(
            pytesseract.image_to_string, picture, lang="+".join(preferred), config="--psm 6", timeout=OCR_TIMEOUT_SECONDS
        )
    except HTTPException:
        raise
    except RuntimeError as error:
        if "timeout" in str(error).lower():
            raise HTTPException(504, "Reading the card took too long. Try a clearer, smaller photo or enter the details manually.")
        raise HTTPException(503, "Card extraction is temporarily unavailable. You can still enter the details manually.")
    except Exception:
        raise HTTPException(503, "Card extraction is temporarily unavailable. You can still enter the details manually.")
    return {
        "record_type": record_type,
        "suggestions": _parse_suggestions(text),
        "ocr_text": text[:12000],
        "language_packs": preferred,
        "language_mode": "script_fallback" if language in OCR_SCRIPT_FALLBACK_LANGUAGES else "dedicated_pack",
        "requires_worker_review": True,
        "image_retained": False,
        "persistent": False,
    }
