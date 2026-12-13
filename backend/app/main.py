from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .api.routes import router
from .config import settings
from .database import Base, SessionLocal, engine
from . import models  # noqa: F401
from .services.demo import seed_demo_data

app = FastAPI(
    title=settings.app_name,
    version="0.3.0",
    description=(
        "PoshanSetu prototype: local CSV ingestion, WHO simplified field-table reference checks, "
        "DCS history, synthetic-data forecasting evaluation, referral workflow and district operations simulation. "
        "All seeded beneficiary data is original synthetic data and not a clinical system."
    ),
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin, "http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(router)


@app.on_event("startup")
def startup() -> None:
    Base.metadata.create_all(bind=engine)
    if settings.seed_demo_data:
        db = SessionLocal()
        try:
            seed_demo_data(db)
        finally:
            db.close()


@app.get("/")
def root():
    return {"name": settings.app_name, "version": "0.3.0", "docs": "/docs", "api": "/api/health"}
