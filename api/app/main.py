from __future__ import annotations
import json, os, time, logging
from contextlib import asynccontextmanager
from collections import defaultdict, deque
from datetime import date, datetime, timedelta
from pathlib import Path
from fastapi import FastAPI, Depends, HTTPException, UploadFile, File, Form, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
import httpx
from sqlalchemy.orm import Session
from sqlalchemy import select, func
from .config import settings
from .database import Base, engine, get_db, SessionLocal
from .models import (
    User,
    Centre,
    Child,
    Measurement,
    Action,
    Referral,
    DistrictMetric,
    DCSMonthly,
    AuditLog,
)
from .schemas import (
    LoginIn,
    CreateUserIn,
    MeasurementIn,
    ReferralIn,
    ReferralUpdateIn,
    ActionUpdateIn,
    SimulationIn,
)
from .security import (
    hash_password,
    verify_password,
    create_access_token,
    current_user,
    require_roles,
)
from .services import (
    audit,
    calculate_dcs,
    refresh_dcs,
    dashboard_summary,
    list_centre_data,
    preview_csv,
    commit_csv,
    record_measurement,
    apply_due_escalations,
    DataValidationError,
)
from .growth_model import growth_model
from .simulation import run_what_if, field_trace
from .care import router as care_router, execute, FIELD
from .mcp_cards import router as mcp_cards_router
from .timeutils import utcnow

LOGIN_ATTEMPTS = defaultdict(deque)
VOICE_ATTEMPTS = defaultdict(deque)

# Bulbul v3 provides a stable, language-specific voice across all 11 supported
# speech languages. The API key is read only by this server process.
VOICE_LANGUAGES = {
    "en-IN": {"label": "English (India)", "speaker": "ishita"},
    "hi-IN": {"label": "हिन्दी", "speaker": "priya"},
    "bn-IN": {"label": "বাংলা", "speaker": "roopa"},
    "gu-IN": {"label": "ગુજરાતી", "speaker": "priya"},
    "kn-IN": {"label": "ಕನ್ನಡ", "speaker": "neha"},
    "ml-IN": {"label": "മലയാളം", "speaker": "pooja"},
    "mr-IN": {"label": "मराठी", "speaker": "priya"},
    "od-IN": {"label": "ଓଡ଼ିଆ", "speaker": "pooja"},
    "pa-IN": {"label": "ਪੰਜਾਬੀ", "speaker": "roopa"},
    "ta-IN": {"label": "தமிழ்", "speaker": "ishita"},
    "te-IN": {"label": "తెలుగు", "speaker": "neha"},
}
VOICE_SOURCE_LANGUAGES = {"en-IN", "hi-IN", "mr-IN", *VOICE_LANGUAGES.keys()}

class VoiceSpeakIn(BaseModel):
    text: str = Field(min_length=1, max_length=1800)
    source_language_code: str = "en-IN"
    target_language_code: str


def _voice_rate_limit(request: Request, limit: int = 35) -> None:
    ip = request.client.host if request.client else "unknown"
    now = time.time()
    window = VOICE_ATTEMPTS[ip]
    while window and now - window[0] > 60:
        window.popleft()
    if len(window) >= limit:
        raise HTTPException(429, "Speech requests are temporarily limited. Please try again shortly.")
    window.append(now)


def _voice_error(response: httpx.Response) -> str:
    try:
        body = response.json()
        detail = body.get("error", {}).get("message") or body.get("message")
    except Exception:
        detail = None
    if response.status_code == 402:
        return "The speech API credits are exhausted. Add credits to the configured Sarvam account."
    if response.status_code in (401, 403):
        return "The speech API key is missing, invalid or expired. Check SARVAM_API_KEY on the backend."
    if response.status_code == 429:
        return "The speech service is receiving too many requests. Please retry in a moment."
    return str(detail or "The speech service could not complete this request.")[:240]


def seed_bootstrap_admin(db: Session):
    # In production, the first administrator is created only from explicitly configured secrets.
    if settings.bootstrap_admin_email and settings.bootstrap_admin_password:
        existing = db.scalar(
            select(User).where(User.email == settings.bootstrap_admin_email.lower())
        )
        if not existing:
            db.add(
                User(
                    email=settings.bootstrap_admin_email.lower(),
                    password_hash=hash_password(settings.bootstrap_admin_password),
                    full_name="District Administrator",
                    role="admin",
                    is_active=True,
                )
            )
            db.commit()


def seed_demo(db: Session):
    if not settings.demo_mode or db.scalar(select(func.count(User.id))):
        return
    from random import Random

    rng = Random()
    admin_email = settings.bootstrap_admin_email or "admin@poshansetu.demo"
    admin_pass = settings.bootstrap_admin_password or "ChangeMeAdmin2026!"
    worker_email = settings.bootstrap_worker_email or "worker@poshansetu.demo"
    worker_pass = settings.bootstrap_worker_password or "ChangeMeWorker2026!"
    centres = []
    names = [
        "Akrani North AWC",
        "Dhadgaon Central AWC",
        "Akkalkuwa East AWC",
        "Taloda Community AWC",
        "Shahada South AWC",
        "Nandurbar Rural AWC",
    ]
    for i, name in enumerate(names):
        c = Centre(
            code=f"AWC-NDB-{i+1:03}",
            name=name,
            district="Nandurbar (demonstration)",
            state="Maharashtra",
            block_name=[
                "Akrani",
                "Dhadgaon",
                "Akkalkuwa",
                "Taloda",
                "Shahada",
                "Nandurbar",
            ][i],
            map_x=12 + (i % 3) * 34 + rng.uniform(-4, 4),
            map_y=18 + (i // 3) * 45 + rng.uniform(-4, 4),
            enrolled_children=18 + rng.randint(0, 12),
            aww_count=1,
            asha_count=1,
            anm_count=1,
            operational_awc=True,
            provenance="synthetic_demo",
        )
        db.add(c)
        db.flush()
        centres.append(c)
    admin = User(
        email=admin_email.lower(),
        password_hash=hash_password(admin_pass),
        full_name="District Administrator",
        role="admin",
        is_active=True,
    )
    worker = User(
        email=worker_email.lower(),
        password_hash=hash_password(worker_pass),
        full_name="Anganwadi Worker",
        role="worker",
        centre_id=centres[0].id,
        is_active=True,
    )
    db.add_all([admin, worker])
    for role in ("asha", "anm"):
        db.add(
            User(
                email=f"{role}@poshansetu.demo",
                password_hash=hash_password(f"ChangeMe{role.upper()}2026!"),
                full_name=role.upper(),
                role=role,
                centre_id=centres[0].id,
            )
        )
    db.flush()
    today = date.today()
    for ci, c in enumerate(centres):
        for j in range(16):
            age_months = 3 + rng.randint(0, 48)
            birth = today - timedelta(days=age_months * 30)
            child = Child(
                pseudonymous_id=f"CH-{ci+1:02}-{j+1:03}",
                centre_id=c.id,
                birth_date=birth,
                sex=rng.choice(["F", "M"]),
                provenance="synthetic_demo",
            )
            db.add(child)
            db.flush()
            baseline = 4.5 + age_months * 0.18 + rng.uniform(-0.7, 0.7)
            for months_back in [3, 2, 1, 0]:
                mdate = today - timedelta(days=months_back * 30)
                weight = max(
                    0.8,
                    baseline
                    - months_back * rng.uniform(0.08, 0.16)
                    + rng.uniform(-0.12, 0.12),
                )
                db.add(
                    Measurement(
                        child_id=child.id,
                        centre_id=c.id,
                        measurement_date=mdate,
                        weight_kg=round(weight, 2),
                        height_cm=round(
                            53
                            + age_months * 0.72
                            - months_back * 0.5
                            + rng.uniform(-1, 1),
                            1,
                        ),
                        device_resolution_kg=0.1,
                        source="synthetic_demo",
                        provenance="synthetic_demo",
                    )
                )
    db.flush()
    for c in centres:
        periods = sorted(
            {
                m.measurement_date.strftime("%Y-%m")
                for m in db.scalars(
                    select(Measurement).where(Measurement.centre_id == c.id)
                ).all()
            }
        )
        for period in periods:
            refresh_dcs(db, c, period)
    # Demonstration tasks and referrals are fictional and clearly marked as demo records.
    first_children = db.scalars(
        select(Child)
        .where(Child.centre_id == centres[0].id)
        .order_by(Child.id)
        .limit(3)
    ).all()
    if len(first_children) >= 3:
        db.add(
            Action(
                child_id=first_children[0].id,
                centre_id=centres[0].id,
                title="Growth pattern requires review",
                description="Demonstration follow-up. Verify the latest measurements and arrange a qualified review if needed.",
                severity="amber",
                owner_role="worker",
                due_at=utcnow() + timedelta(days=5),
                status="open",
                provenance="synthetic_demo",
            )
        )
        db.add(
            Action(
                child_id=first_children[1].id,
                centre_id=centres[0].id,
                title="Measurement quality check",
                description="Demonstration task to verify the weighing process and device condition.",
                severity="amber",
                owner_role="supervisor",
                due_at=utcnow() + timedelta(days=10),
                status="in_progress",
                provenance="synthetic_demo",
            )
        )
        db.add(
            Referral(
                child_id=first_children[0].id,
                centre_id=centres[0].id,
                facility_name="Demonstration Primary Health Centre",
                reason="Fictional referral record for workflow demonstration",
                status="referred",
                provenance="synthetic_demo",
            )
        )
        db.add(
            Referral(
                child_id=first_children[1].id,
                centre_id=centres[0].id,
                facility_name="Demonstration Community Health Centre",
                reason="Fictional referral record for workflow demonstration",
                status="acknowledged",
                acknowledged_at=utcnow() - timedelta(days=1),
                provenance="synthetic_demo",
            )
        )
    # One public aggregate example, for demonstration until a verified source file is imported.
    db.add(
        DistrictMetric(
            district="Nandurbar",
            district_code="MH-497",
            period=today.strftime("%Y-%m"),
            indicator="operational_awc_demo",
            value=len(centres),
            unit="centres",
            source="PoshanSetu synthetic demo",
            source_url="",
            provenance="synthetic_demo",
        )
    )
    db.commit()


def initialize_app():
    if settings.app_env == "production":
        if (
            len(settings.secret_key) < 32
            or settings.secret_key == "development-only-change-this-secret"
        ):
            raise RuntimeError(
                "Set a unique SECRET_KEY of at least 32 characters for production."
            )
        if settings.demo_mode:
            raise RuntimeError("DEMO_MODE must be false in production.")
    if settings.app_env != "production":
        Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_demo(db)
        seed_bootstrap_admin(db)
        if settings.app_env == "production":
            if (
                settings.bootstrap_admin_password
                and len(settings.bootstrap_admin_password) < 12
            ):
                raise RuntimeError(
                    "BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters."
                )
            if not db.scalar(select(func.count(User.id))):
                raise RuntimeError(
                    "No administrator exists. Set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD before the first production start."
                )


def scoped_centre_ids(db: Session, user: User) -> list[int] | None:
    """Return the centre IDs visible to a block or district scoped account."""
    query = select(Centre.id)
    if user.role in FIELD:
        return [user.centre_id] if user.centre_id else []
    if user.role == "cdpo":
        if not user.scope_district or not user.scope_block:
            raise HTTPException(
                403, "This CDPO account needs a district and block assignment."
            )
        query = query.where(
            Centre.district == user.scope_district,
            Centre.block_name == user.scope_block,
        )
        return list(db.scalars(query).all())
    if user.role == "district_officer":
        if not user.scope_district:
            raise HTTPException(
                403, "This District Officer account needs a district assignment."
            )
        query = query.where(Centre.district == user.scope_district)
        return list(db.scalars(query).all())
    return None


def ensure_centre_scope(db: Session, user: User, centre_id: int) -> None:
    allowed = scoped_centre_ids(db, user)
    if allowed is not None and centre_id not in allowed:
        raise HTTPException(403, "This record is outside your assigned area.")


@asynccontextmanager
async def lifespan(app: FastAPI):
    initialize_app()
    yield


app = FastAPI(
    title="PoshanSetu",
    version="1.0.0",
    docs_url="/docs" if settings.app_env != "production" else None,
    redoc_url=None,
    openapi_url=None if settings.app_env == "production" else "/openapi.json",
    lifespan=lifespan,
)


app.include_router(care_router)
app.include_router(mcp_cards_router)


@app.middleware("http")
async def protect_api_responses(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store, private"
        response.headers["Pragma"] = "no-cache"
    return response


# Register CORS after HTTP middleware, matching BriefReady's direct API pattern.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Guest-ID"],
    max_age=600,
)


@app.exception_handler(DataValidationError)
async def validation_error_handler(request, exc):
    return JSONResponse(
        status_code=422, content={"message": str(exc), "code": "validation_error"}
    )


@app.exception_handler(Exception)
async def unhandled_error_handler(request, exc):
    # Detailed exceptions are retained in service logs, never returned to the browser.
    logging.getLogger("poshansetu").error(
        "Unhandled application error on %s %s (%s)",
        request.method,
        request.url.path,
        type(exc).__name__,
    )
    return JSONResponse(
        status_code=500,
        content={
            "message": "Something went wrong. Please try again.",
            "code": "internal_error",
        },
    )


@app.get("/api/v1/health/live")
def live():
    return {"status": "ok", "service": "PoshanSetu"}


@app.get("/api/v1/public/voice/status")
def voice_status():
    return {
        "configured": bool(settings.sarvam_api_key),
        "tts_languages": [
            {"code": code, "label": value["label"]}
            for code, value in VOICE_LANGUAGES.items()
        ],
        "stt_languages": [
            "en-IN", "hi-IN", "bn-IN", "gu-IN", "kn-IN", "ml-IN", "mr-IN",
            "od-IN", "pa-IN", "ta-IN", "te-IN", "as-IN", "ur-IN", "ne-IN",
            "kok-IN", "ks-IN", "sd-IN", "sa-IN", "sat-IN", "mni-IN",
            "brx-IN", "mai-IN", "doi-IN",
        ],
    }


@app.post("/api/v1/public/voice/speak")
async def voice_speak(payload: VoiceSpeakIn, request: Request):
    _voice_rate_limit(request)
    if not settings.sarvam_api_key:
        raise HTTPException(503, "Speech is not configured yet. Add SARVAM_API_KEY to the backend environment.")
    target = payload.target_language_code
    source = payload.source_language_code
    if target not in VOICE_LANGUAGES:
        raise HTTPException(422, "Read-aloud is available in 11 supported Indian languages.")
    if source not in VOICE_SOURCE_LANGUAGES:
        source = "en-IN"
    text = payload.text.strip()
    if not text:
        raise HTTPException(422, "Add some text to read aloud.")

    headers = {"api-subscription-key": settings.sarvam_api_key}
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(170.0, connect=15.0)) as client:
            if source != target:
                translated = await client.post(
                    "https://api.sarvam.ai/translate",
                    headers=headers,
                    json={
                        "input": text[:1800],
                        "source_language_code": source,
                        "target_language_code": target,
                        "model": "mayura:v1",
                        "mode": "modern-colloquial",
                        "output_script": "fully-native",
                    },
                )
                if not translated.is_success:
                    raise HTTPException(502, _voice_error(translated))
                text = translated.json().get("translated_text", "").strip()
                if not text:
                    raise HTTPException(502, "The translation service returned an empty result.")

            speech = await client.post(
                "https://api.sarvam.ai/text-to-speech",
                headers=headers,
                json={
                    "text": text[:2500],
                    "language_code": target,
                    "model": "bulbul:v3",
                    "speaker": VOICE_LANGUAGES[target]["speaker"],
                    "pace": 0.92,
                    "loudness": 1.0,
                    "speech_sample_rate": 24000,
                    "output_audio_codec": "wav",
                    "enable_preprocessing": True,
                },
            )
            if not speech.is_success:
                raise HTTPException(502, _voice_error(speech))
            audio = speech.json().get("audios", [None])[0]
            if not audio:
                raise HTTPException(502, "The speech service returned no audio.")
            return {"audio_base64": audio, "content_type": "audio/wav", "language_code": target}
    except HTTPException:
        raise
    except httpx.TimeoutException:
        raise HTTPException(504, "The speech service took too long. Please try again.")
    except httpx.HTTPError:
        raise HTTPException(502, "Could not reach the speech provider. Please try again.")


@app.post("/api/v1/public/voice/transcribe")
async def voice_transcribe(
    request: Request,
    file: UploadFile = File(...),
    language_code: str = Form("unknown"),
    translate_to_english: bool = Form(False),
):
    _voice_rate_limit(request)
    if not settings.sarvam_api_key:
        raise HTTPException(503, "Speech recognition is not configured. Add SARVAM_API_KEY to the backend environment.")
    allowed = {
        "en-IN", "hi-IN", "bn-IN", "gu-IN", "kn-IN", "ml-IN", "mr-IN", "od-IN",
        "pa-IN", "ta-IN", "te-IN", "as-IN", "ur-IN", "ne-IN", "kok-IN", "ks-IN",
        "sd-IN", "sa-IN", "sat-IN", "mni-IN", "brx-IN", "mai-IN", "doi-IN", "unknown",
    }
    if language_code not in allowed:
        raise HTTPException(422, "Choose a supported speech language.")
    content = await file.read(8 * 1024 * 1024 + 1)
    if not content:
        raise HTTPException(422, "No audio was recorded. Please try again.")
    if len(content) > 8 * 1024 * 1024:
        raise HTTPException(413, "The recording is too large. Keep it under 30 seconds.")
    if len(content) < 512:
        raise HTTPException(422, "The recording is too short. Please speak a little longer.")

    headers = {"api-subscription-key": settings.sarvam_api_key}
    form = {
        "model": "saaras:v4",
        "language_code": language_code,
        "mode": "translate" if translate_to_english else "transcribe",
    }
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(170.0, connect=15.0)) as client:
            response = await client.post(
                "https://api.sarvam.ai/speech-to-text",
                headers=headers,
                data=form,
                files={"file": (file.filename or "speech.webm", content, file.content_type or "audio/webm")},
            )
            if not response.is_success:
                raise HTTPException(502, _voice_error(response))
            body = response.json()
            transcript = (body.get("transcript") or "").strip()
            if not transcript:
                raise HTTPException(422, "No speech was detected. Please try again.")
            return {
                "transcript": transcript,
                "language_code": body.get("language_code") or language_code,
            }
    except HTTPException:
        raise
    except httpx.TimeoutException:
        raise HTTPException(504, "Speech recognition took too long. Please try again.")
    except httpx.HTTPError:
        raise HTTPException(502, "Could not reach the speech recognition provider.")


@app.get("/api/v1/health/ready")
def ready(db: Session = Depends(get_db)):
    db.execute(select(1))
    return {
        "status": "ready",
        "database": "connected",
        "model": growth_model.status()["available"],
    }


@app.post("/api/v1/auth/login")
def login(payload: LoginIn, request: Request, db: Session = Depends(get_db)):
    ip = request.client.host if request.client else "unknown"
    now = time.time()
    attempts = LOGIN_ATTEMPTS[ip]
    while attempts and now - attempts[0] > 900:
        attempts.popleft()
    if len(attempts) >= 10:
        raise HTTPException(429, "Too many sign-in attempts. Please wait 15 minutes.")
    user = db.scalar(select(User).where(User.email == payload.email.strip().lower()))
    if (
        not user
        or not user.is_active
        or not verify_password(payload.password, user.password_hash)
    ):
        attempts.append(now)
        raise HTTPException(401, "Email or password is incorrect.")
    attempts.clear()
    return {
        "access_token": create_access_token(user),
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "centre_id": user.centre_id,
            "scope_district": user.scope_district,
            "scope_block": user.scope_block,
        },
    }


@app.get("/api/v1/auth/me")
def me(user: User = Depends(current_user)):
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "centre_id": user.centre_id,
        "scope_district": user.scope_district,
        "scope_block": user.scope_block,
    }


@app.post("/api/v1/admin/users")
def create_user(
    payload: CreateUserIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin")),
):
    if payload.role not in {
        "admin",
        "worker",
        "asha",
        "anm",
        "supervisor",
        "cdpo",
        "district_officer",
    }:
        raise HTTPException(422, "Invalid role.")
    if db.scalar(select(User).where(User.email == payload.email.lower())):
        raise HTTPException(409, "An account with this email already exists.")
    if payload.role in FIELD and not payload.centre_id:
        raise HTTPException(422, "A centre is required for worker accounts.")
    if payload.role == "cdpo" and (
        not payload.scope_district or not payload.scope_block
    ):
        raise HTTPException(422, "A district and block are required for CDPO accounts.")
    if payload.role == "district_officer" and not payload.scope_district:
        raise HTTPException(
            422, "A district is required for District Officer accounts."
        )
    if payload.centre_id and not db.get(Centre, payload.centre_id):
        raise HTTPException(422, "The selected centre does not exist.")
    if payload.role in {"cdpo", "district_officer"}:
        district_exists = db.scalar(
            select(Centre.id).where(Centre.district == payload.scope_district)
        )
        if not district_exists:
            raise HTTPException(
                422, "Import centres for this district before creating the account."
            )
        if payload.role == "cdpo" and not db.scalar(
            select(Centre.id).where(
                Centre.district == payload.scope_district,
                Centre.block_name == payload.scope_block,
            )
        ):
            raise HTTPException(
                422, "No imported centres match this district and block."
            )
    item = User(
        email=payload.email.lower(),
        password_hash=hash_password(payload.password),
        full_name=payload.full_name,
        role=payload.role,
        centre_id=payload.centre_id,
        scope_district=payload.scope_district,
        scope_block=payload.scope_block,
        is_active=True,
    )
    db.add(item)
    db.flush()
    audit(db, user.id, "user_created", "user", item.id, {"role": item.role})
    db.commit()
    return {"id": item.id, "email": item.email, "role": item.role}


@app.get("/api/v1/admin/users")
def list_users(
    db: Session = Depends(get_db), user: User = Depends(require_roles("admin"))
):
    return [
        {
            "id": u.id,
            "email": u.email,
            "full_name": u.full_name,
            "role": u.role,
            "centre_id": u.centre_id,
            "scope_district": u.scope_district,
            "scope_block": u.scope_block,
            "is_active": u.is_active,
            "created_at": u.created_at.isoformat(),
        }
        for u in db.scalars(select(User).order_by(User.created_at.desc())).all()
    ]


@app.get("/api/v1/admin/overview")
def admin_overview(
    db: Session = Depends(get_db),
    user: User = Depends(
        require_roles("admin", "supervisor", "cdpo", "district_officer")
    ),
):
    ids = scoped_centre_ids(db, user)
    apply_due_escalations(db, user.id, ids)
    db.commit()
    summary = dashboard_summary(db, ids)
    centres = list_centre_data(db, ids)
    centre_filter = Action.centre_id.in_(ids) if ids is not None else True
    referral_filter = Referral.centre_id.in_(ids) if ids is not None else True
    dcs_filter = DCSMonthly.centre_id.in_(ids) if ids is not None else True
    actions = db.scalars(
        select(Action)
        .where(centre_filter, Action.status.in_(["open", "in_progress"]))
        .order_by(Action.due_at.asc())
        .limit(12)
    ).all()
    referrals = db.scalars(
        select(Referral)
        .where(referral_filter, Referral.status.notin_(["closed", "cancelled"]))
        .order_by(Referral.referred_on.desc())
        .limit(10)
    ).all()
    # Scope chart aggregates before grouping. Directory and task lists have independent page limits.
    by_year = func.extract("year", Measurement.measurement_date)
    by_month = func.extract("month", Measurement.measurement_date)
    measures = db.execute(
        select(
            by_year,
            by_month,
            func.count(Measurement.id),
            func.avg(Measurement.weight_kg),
        )
        .where(
            Measurement.valid.is_(True),
            Measurement.centre_id.in_(ids) if ids is not None else True,
        )
        .group_by(by_year, by_month)
        .order_by(by_year.desc(), by_month.desc())
        .limit(12)
    ).all()
    stages = db.execute(
        select(Referral.status, func.count(Referral.id))
        .where(referral_filter)
        .group_by(Referral.status)
    ).all()
    trend = db.execute(
        select(DCSMonthly.period, func.avg(DCSMonthly.score))
        .where(dcs_filter, DCSMonthly.score.is_not(None))
        .group_by(DCSMonthly.period)
        .order_by(DCSMonthly.period.desc())
        .limit(12)
    ).all()
    return {
        **summary,
        "monthly_measurements": [
            {
                "period": f"{int(y):04}-{int(m):02}",
                "n": int(n),
                "value": round(float(w), 2),
            }
            for y, m, n, w in reversed(measures)
        ],
        "referral_stages": dict(stages),
        "dcs_history": [
            {"period": p, "score": round(float(v), 1)} for p, v in reversed(trend)
        ],
        "centres": centres,
        "actions": [action_out(x, db) for x in actions],
        "referrals": [referral_out(x, db) for x in referrals],
        "model": growth_model.status(),
    }


def action_out(a, db):
    ch = db.get(Child, a.child_id)
    c = db.get(Centre, a.centre_id)
    return {
        "id": a.id,
        "child_id": a.child_id,
        "child_code": ch.pseudonymous_id if ch else "Unknown",
        "centre_id": a.centre_id,
        "centre_name": c.name if c else "Unknown",
        "title": a.title,
        "description": a.description,
        "severity": a.severity,
        "version": a.updated_at.isoformat(),
        "owner_role": a.owner_role,
        "due_at": a.due_at.isoformat() if a.due_at else None,
        "status": a.status,
        "escalation_level": a.escalation_level,
        "provenance": a.provenance,
    }


def referral_out(r, db):
    ch = db.get(Child, r.child_id)
    c = db.get(Centre, r.centre_id)
    return {
        "id": r.id,
        "child_id": r.child_id,
        "child_code": ch.pseudonymous_id if ch else "Unknown",
        "centre_id": r.centre_id,
        "centre_name": c.name if c else "Unknown",
        "facility_name": r.facility_name,
        "reason": r.reason,
        "status": r.status,
        "referred_on": r.referred_on.isoformat(),
        "acknowledged_at": r.acknowledged_at.isoformat() if r.acknowledged_at else None,
        "followup_at": r.followup_at.isoformat() if r.followup_at else None,
        "closed_at": r.closed_at.isoformat() if r.closed_at else None,
        "outcome_note": r.outcome_note,
        "provenance": r.provenance,
    }


@app.get("/api/v1/admin/centres")
def centres(
    db: Session = Depends(get_db),
    user: User = Depends(
        require_roles("admin", "supervisor", "cdpo", "district_officer")
    ),
):
    return list_centre_data(db, scoped_centre_ids(db, user))


@app.get("/api/v1/admin/children")
def admin_children(
    search: str = "",
    centre_id: int | None = None,
    limit: int = 100,
    db: Session = Depends(get_db),
    user: User = Depends(
        require_roles("admin", "supervisor", "cdpo", "district_officer")
    ),
):
    q = select(Child).join(Centre)
    ids = scoped_centre_ids(db, user)
    if ids is not None:
        q = q.where(Child.centre_id.in_(ids))
    if search:
        q = q.where(Child.pseudonymous_id.ilike(f"%{search}%"))
    if centre_id:
        q = q.where(Child.centre_id == centre_id)
    return [
        child_out(ch, db)
        for ch in db.scalars(
            q.order_by(Child.id.desc()).limit(min(max(limit, 1), 500))
        ).all()
    ]


def child_out(ch, db):
    c = db.get(Centre, ch.centre_id)
    rows = db.scalars(
        select(Measurement)
        .where(Measurement.child_id == ch.id)
        .order_by(Measurement.measurement_date.desc())
        .limit(6)
    ).all()
    return {
        "id": ch.id,
        "pseudonymous_id": ch.pseudonymous_id,
        "centre_id": ch.centre_id,
        "centre_name": c.name if c else "Unknown",
        "age_months": max(0, (date.today() - ch.birth_date).days // 30),
        "sex": ch.sex,
        "measurements": [
            {
                "date": m.measurement_date.isoformat(),
                "weight_kg": m.weight_kg,
                "height_cm": m.height_cm,
                "provenance": m.provenance,
            }
            for m in reversed(rows)
        ],
        "provenance": ch.provenance,
    }


@app.get("/api/v1/admin/dcs/history")
def dcs_history(
    centre_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(
        require_roles("admin", "supervisor", "cdpo", "district_officer")
    ),
):
    q = select(DCSMonthly).order_by(DCSMonthly.period.asc())
    ids = scoped_centre_ids(db, user)
    if ids is not None:
        q = q.where(DCSMonthly.centre_id.in_(ids))
    if centre_id:
        q = q.where(DCSMonthly.centre_id == centre_id)
    return [
        {
            "centre_id": x.centre_id,
            "period": x.period,
            "score": x.score,
            "status": x.status,
            "components": json.loads(x.components_json),
            "flags": json.loads(x.flags_json),
        }
        for x in db.scalars(q).all()
    ]


@app.post("/api/v1/admin/dcs/recalculate")
def recalc_dcs(
    period: str,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "supervisor")),
):
    if not __import__("re").fullmatch(r"\d{4}-(0[1-9]|1[0-2])", period):
        raise HTTPException(422, "Period must be YYYY-MM.")
    results = []
    for c in db.scalars(select(Centre)).all():
        results.append(
            {"centre_id": c.id, "centre_name": c.name, **refresh_dcs(db, c, period)}
        )
    audit(
        db, user.id, "dcs_recalculated", "district", period, {"centres": len(results)}
    )
    db.commit()
    return {"period": period, "results": results}


@app.get("/api/v1/admin/model/status")
def model_status(
    user: User = Depends(
        require_roles("admin", "supervisor", "cdpo", "district_officer")
    )
):
    return growth_model.status()


@app.post("/api/v1/admin/model/reload")
def reload_model(user: User = Depends(require_roles("admin"))):
    growth_model.reload()
    return growth_model.status()


@app.get("/api/v1/admin/forecasts")
def forecasts(
    db: Session = Depends(get_db),
    user: User = Depends(
        require_roles("admin", "supervisor", "cdpo", "district_officer")
    ),
):
    status = growth_model.status()
    if not status["available"]:
        return {
            "model": status,
            "items": [],
            "message": "Forecasts are produced only after a validated model artifact is supplied. No estimates are fabricated.",
        }
    items = []
    skipped = 0
    ids = scoped_centre_ids(db, user)
    q = select(Child).where(Child.active == True)
    if ids is not None:
        q = q.where(Child.centre_id.in_(ids))
    for child in db.scalars(q.limit(5000)).all():
        measurements = db.scalars(
            select(Measurement)
            .where(Measurement.child_id == child.id, Measurement.valid == True)
            .order_by(Measurement.measurement_date.asc())
        ).all()
        try:
            items.append(growth_model.predict(measurements, child))
        except Exception:
            skipped += 1
    return {
        "model": status,
        "items": items,
        "skipped_insufficient_history": skipped,
        "message": "Experimental 30-day estimates. These are not diagnoses and must not trigger automatic alerts.",
    }


@app.post("/api/v1/admin/simulation/run")
def run_sim(
    payload: SimulationIn,
    user: User = Depends(require_roles("admin", "district_officer", "cdpo")),
):
    try:
        return run_what_if(payload.model_dump(), settings.simulation_seeds)
    except RuntimeError as exc:
        raise HTTPException(503, str(exc))


@app.post("/api/v1/admin/import/preview")
async def import_preview(
    kind: str = Form(...),
    file: UploadFile = File(...),
    user: User = Depends(require_roles("admin")),
):
    if kind not in {"measurements", "district_metrics", "centres"}:
        raise HTTPException(422, "Choose centres, district_metrics or measurements.")
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(422, "Please upload a CSV file.")
    data = await file.read(10 * 1024 * 1024 + 1)
    result = preview_csv(data, kind)
    return {**result, "filename": Path(file.filename).name}


@app.post("/api/v1/admin/import/commit")
async def import_commit(
    kind: str = Form(...),
    source_url: str = Form(""),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin")),
):
    if kind not in {"measurements", "district_metrics", "centres"}:
        raise HTTPException(422, "Choose centres, district_metrics or measurements.")
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(422, "Please upload a CSV file.")
    data = await file.read(10 * 1024 * 1024 + 1)
    result = commit_csv(db, data, kind, source_url, user.id)
    db.commit()
    return result


@app.get("/api/v1/admin/metrics")
def district_metrics(
    district_code: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(
        require_roles("admin", "supervisor", "cdpo", "district_officer")
    ),
):
    q = select(DistrictMetric).order_by(DistrictMetric.period.asc())
    if user.role in {"cdpo", "district_officer"} and user.scope_district:
        q = q.where(DistrictMetric.district == user.scope_district)
    if district_code:
        q = q.where(DistrictMetric.district_code == district_code)
    return [
        {
            "district": m.district,
            "district_code": m.district_code,
            "period": m.period,
            "indicator": m.indicator,
            "value": m.value,
            "unit": m.unit,
            "source": m.source,
            "source_url": m.source_url,
            "provenance": m.provenance,
        }
        for m in db.scalars(q.limit(5000)).all()
    ]


@app.get("/api/v1/admin/actions")
def admin_actions(
    status: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(
        require_roles("admin", "supervisor", "cdpo", "district_officer")
    ),
):
    ids = scoped_centre_ids(db, user)
    apply_due_escalations(db, user.id, ids)
    db.commit()
    q = select(Action).order_by(Action.due_at.asc())
    if ids is not None:
        q = q.where(Action.centre_id.in_(ids))
    if status:
        q = q.where(Action.status == status)
    return [action_out(a, db) for a in db.scalars(q.limit(500)).all()]


@app.patch("/api/v1/admin/actions/{action_id}")
def update_action(
    action_id: int,
    payload: ActionUpdateIn,
    db: Session = Depends(get_db),
    user: User = Depends(
        require_roles("admin", "supervisor", "cdpo", "district_officer")
    ),
):
    return execute(
        db, user, f"/admin/actions/{action_id}", payload.model_dump(mode="json")
    )


@app.post("/api/v1/admin/escalations/run")
def run_escalations(
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "supervisor")),
):
    changed = apply_due_escalations(db, user.id)
    db.commit()
    return {"updated": changed, "message": f"{changed} overdue actions escalated."}


@app.get("/api/v1/admin/referrals")
def admin_referrals(
    db: Session = Depends(get_db),
    user: User = Depends(
        require_roles("admin", "supervisor", "cdpo", "district_officer")
    ),
):
    q = select(Referral).order_by(Referral.referred_on.desc())
    ids = scoped_centre_ids(db, user)
    if ids is not None:
        q = q.where(Referral.centre_id.in_(ids))
    return [referral_out(r, db) for r in db.scalars(q.limit(500)).all()]


@app.patch("/api/v1/admin/referrals/{referral_id}")
def admin_update_referral(
    referral_id: int,
    payload: ReferralUpdateIn,
    db: Session = Depends(get_db),
    user: User = Depends(
        require_roles("admin", "supervisor", "cdpo", "district_officer")
    ),
):
    return execute(
        db, user, f"/admin/referrals/{referral_id}", payload.model_dump(mode="json")
    )


@app.get("/api/v1/worker/overview")
def worker_overview(
    centre_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("worker", "admin")),
):
    if user.role != "admin" or centre_id is None:
        centre_id = user.centre_id
    if centre_id is not None and not db.get(Centre, centre_id):
        raise HTTPException(404, "Centre not found.")
    apply_due_escalations(db, user.id, [centre_id] if centre_id is not None else [])
    db.commit()
    return _centre_report(db, centre_id, "worker")


@app.get("/api/v1/worker/reports")
def assigned_reports(
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("asha", "anm")),
):
    # Derive scope only from the authenticated assignment, even for a supplied query string.
    return _centre_report(db, user.centre_id, user.role)


def _centre_report(db, centre_id, owner):
    if centre_id is None:
        raise HTTPException(409, "This account is not assigned to an Anganwadi Centre.")
    c = db.get(Centre, centre_id)
    if c is None:
        raise HTTPException(404, "Centre not found.")
    children = db.scalars(
        select(Child)
        .where(Child.centre_id == centre_id, Child.active == True)
        .order_by(Child.pseudonymous_id)
    ).all()
    actions = db.scalars(
        select(Action)
        .where(
            Action.centre_id == centre_id,
            Action.owner_role == owner,
            Action.status.in_(["open", "in_progress"]),
        )
        .order_by(Action.due_at.asc())
    ).all()
    referrals = db.scalars(
        select(Referral)
        .where(
            Referral.centre_id == centre_id,
            Referral.status.notin_(["closed", "cancelled"]),
        )
        .order_by(Referral.referred_on.desc())
    ).all()
    return {
        "centre": {
            "id": c.id,
            "code": c.code,
            "name": c.name,
            "district": c.district,
            "block": c.block_name,
            "provenance": c.provenance,
        },
        "children": [child_out(x, db) for x in children],
        "actions": [action_out(x, db) for x in actions],
        "referrals": [referral_out(x, db) for x in referrals],
        "pending_count": len(actions) + len(referrals),
    }


@app.get("/api/v1/worker/children")
def worker_children(
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("worker", "admin")),
):
    if user.centre_id is None:
        return []
    return [
        child_out(ch, db)
        for ch in db.scalars(
            select(Child)
            .where(Child.centre_id == user.centre_id, Child.active == True)
            .order_by(Child.pseudonymous_id)
        ).all()
    ]


@app.post("/api/v1/worker/children/{child_id}/measurements")
def worker_measurement(
    child_id: int,
    payload: MeasurementIn,
    db: Session = Depends(get_db),
    user: User = Depends(
        require_roles("worker", "admin", "supervisor", "cdpo", "district_officer")
    ),
):
    return execute(
        db,
        user,
        f"/worker/children/{child_id}/measurements",
        payload.model_dump(mode="json"),
    )


@app.post("/api/v1/worker/referrals")
def create_referral(
    payload: ReferralIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("worker", "admin", "asha", "anm")),
):
    return execute(db, user, f"/worker/referrals", payload.model_dump(mode="json"))


@app.patch("/api/v1/worker/referrals/{referral_id}")
def update_referral(
    referral_id: int,
    payload: ReferralUpdateIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("worker", "admin", "asha", "anm")),
):
    return execute(
        db, user, f"/worker/referrals/{referral_id}", payload.model_dump(mode="json")
    )


@app.get("/api/v1/worker/actions")
def worker_actions(
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("worker", "admin")),
):
    if user.centre_id is None:
        return []
    apply_due_escalations(db, user.id, [user.centre_id])
    db.commit()
    return [
        action_out(a, db)
        for a in db.scalars(
            select(Action)
            .where(
                Action.centre_id == user.centre_id,
                Action.owner_role == "worker",
                Action.status.in_(["open", "in_progress"]),
            )
            .order_by(Action.due_at.asc())
        ).all()
    ]


@app.patch("/api/v1/worker/actions/{action_id}")
def worker_update_action(
    action_id: int,
    payload: ActionUpdateIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("worker", "admin")),
):
    return execute(
        db, user, f"/worker/actions/{action_id}", payload.model_dump(mode="json")
    )


@app.get("/api/v1/worker/model/status")
def worker_model_status(user: User = Depends(require_roles("worker", "admin"))):
    return growth_model.status()


@app.get("/api/v1/worker/child/{child_id}/forecast")
def worker_child_forecast(
    child_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(
        require_roles("worker", "admin", "supervisor", "cdpo", "district_officer")
    ),
):
    ch = db.get(Child, child_id)
    if not ch:
        raise HTTPException(404, "Child record not found.")
    if user.role == "worker" and ch.centre_id != user.centre_id:
        raise HTTPException(403, "This child is not assigned to your centre.")
    ensure_centre_scope(db, user, ch.centre_id)
    rows = db.scalars(
        select(Measurement)
        .where(Measurement.child_id == child_id, Measurement.valid == True)
        .order_by(Measurement.measurement_date.asc())
    ).all()
    try:
        return growth_model.predict(rows, ch)
    except Exception as exc:
        from .growth_model import ModelUnavailable

        if isinstance(exc, ModelUnavailable) and growth_model.model is not None:
            raise HTTPException(422, str(exc)) from exc
        raise HTTPException(
            503, "Growth estimate unavailable. Please try again later."
        ) from exc


PUBLIC_SIM_ATTEMPTS = defaultdict(deque)


@app.post("/api/v1/public/simulation/run")
def public_simulation(payload: SimulationIn, request: Request):
    ip = request.client.host if request.client else "unknown"
    now = time.monotonic()
    attempts = PUBLIC_SIM_ATTEMPTS[ip]
    while attempts and now - attempts[0] > 60:
        attempts.popleft()
    if len(attempts) >= 4:
        raise HTTPException(
            429, "Please wait a moment before running another scenario."
        )
    attempts.append(now)
    if (
        payload.alerts_per_day > 40
        or payload.horizon_days > 60
        or payload.workers > 25
        or payload.referral_slots > 10
    ):
        raise HTTPException(
            422, "Choose a smaller scenario to explore in the guest workspace."
        )
    data = payload.model_dump()
    data.update(
        provenance="assumed", calibrated=False, district="Demo district"
    )
    return run_what_if(data, min(settings.simulation_seeds, 5))


@app.get("/api/v1/public/nandurbar")
def nandurbar_evidence():
    from .nandurbar import evidence

    return evidence()


@app.get("/api/v1/public/demo-forecast/{child_id}")
def demo_forecast(child_id: int):
    from types import SimpleNamespace
    from datetime import date, timedelta

    centre, index = divmod(child_id, 100)
    if not 1 <= centre <= 6 or not 0 <= index < 4:
        raise HTTPException(404, "Sample record not found.")
    today = date.today()
    child = SimpleNamespace(
        id=child_id,
        pseudonymous_id=f"SAMPLE-{centre}-{index+1}",
        birth_date=today - timedelta(days=(12 + index * 3) * 30),
        sex="F" if index % 2 else "M",
        provenance="synthetic_demo",
    )
    rows = [
        SimpleNamespace(
            measurement_date=today - timedelta(days=d),
            weight_kg=7 + index * 0.6 + j * 0.2,
            height_cm=70 + index * 3 + j,
        )
        for j, d in enumerate([60, 30, 0])
    ]
    try:
        return growth_model.predict(rows, child)
    except Exception:
        raise HTTPException(503, "Growth estimate unavailable. Please try again later.")


@app.get("/api/v1/public/demo-model-status")
def demo_model_status():
    return {"available": growth_model.model is not None, "demo_only": True}


@app.get("/api/v1/public/demo-district-metrics")
def demo_district_metrics():
    from .nandurbar import evidence

    return [
        {
            "district": "Nandurbar",
            "district_code": "",
            "period": r["report_month"],
            "indicator": r["metric"],
            "value": float(r["value"]),
            "unit": r["unit"],
            "source": r["source"],
            "provenance": "Historical public report (team supplied)",
        }
        for r in evidence()["observations"]
        if r["type"] == "observation"
    ]


@app.post("/api/v1/public/demo-forecast/{child_id}")
def demo_updated_forecast(child_id: int, payload: dict):
    from types import SimpleNamespace
    from datetime import date, timedelta

    centre, index = divmod(child_id, 100)
    if not 1 <= centre <= 500 or not 0 <= index < 20:
        raise HTTPException(404, "Sample record not found.")
    from .care import today as india_day

    today = india_day()
    months = payload.get("age_months", 15 + index)
    # Earlier browser snapshots used a different generated age band.
    if months not in (15 + index, 24 + index):
        raise HTTPException(422, "Check the measurement history.")
    child = SimpleNamespace(
        id=child_id,
        pseudonymous_id=f"CH-{centre:03}-{index+1:02}",
        birth_date=today - timedelta(days=months * 30),
        sex="F" if index % 2 else "M",
        provenance="synthetic_demo",
    )
    try:
        raw = payload["measurements"]
        if not isinstance(raw, list) or not 3 <= len(raw) <= 120:
            raise ValueError()
        rows = []
        for item in raw:
            m = MeasurementIn(
                measurement_date=item["date"],
                weight_kg=item["weight_kg"],
                height_cm=item.get("height_cm"),
            )
            if not child.birth_date <= m.measurement_date <= today:
                raise ValueError()
            rows.append(
                SimpleNamespace(
                    measurement_date=m.measurement_date,
                    weight_kg=m.weight_kg,
                    height_cm=m.height_cm,
                )
            )
        rows.sort(key=lambda r: r.measurement_date)
        if len({r.measurement_date for r in rows}) != len(rows):
            raise ValueError()
    except (ValueError, TypeError, KeyError):
        raise HTTPException(422, "Check the sample measurement history.")
    if (rows[-1].measurement_date - child.birth_date).days > 730:
        raise HTTPException(
            422, "This research estimate is limited to children up to two years old."
        )
    try:
        return growth_model.predict(rows, child)
    except Exception:
        raise HTTPException(
            422, "A growth estimate is not available for this measurement history."
        )


@app.post("/api/v1/public/simulation/trace")
def simulate_visits(payload: SimulationIn):
    if payload.alerts_per_day > 40 or payload.workers > 25 or payload.horizon_days > 60:
        raise HTTPException(
            422, "Choose a smaller scenario to explore in the guest workspace."
        )
    return field_trace(payload.model_dump())
