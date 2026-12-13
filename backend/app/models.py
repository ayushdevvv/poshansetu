from datetime import date, datetime
from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


class Centre(Base):
    __tablename__ = "centres"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(160))
    block: Mapped[str] = mapped_column(String(120))
    district: Mapped[str] = mapped_column(String(120))
    state: Mapped[str] = mapped_column(String(120), default="Demo State")
    enrolled_children: Mapped[int] = mapped_column(Integer, default=0)
    benchmark_wasting_rate: Mapped[float | None] = mapped_column(Float, nullable=True)
    benchmark_standard_error: Mapped[float | None] = mapped_column(Float, nullable=True)
    measurement_resolution_kg: Mapped[float] = mapped_column(Float, default=0.1)
    worker_code: Mapped[str] = mapped_column(String(40), default="AWW-DEMO")
    worker_name: Mapped[str] = mapped_column(String(120), default="Demo field worker")
    map_x: Mapped[float] = mapped_column(Float, default=0.0)
    map_y: Mapped[float] = mapped_column(Float, default=0.0)
    nearest_facility_km: Mapped[float] = mapped_column(Float, default=4.0)
    facility_name: Mapped[str] = mapped_column(String(160), default="Demo Primary Health Centre")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    children: Mapped[list["Child"]] = relationship(back_populates="centre", cascade="all, delete-orphan")


class Child(Base):
    __tablename__ = "children"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    pseudonym: Mapped[str] = mapped_column(String(48), unique=True, index=True)
    age_months: Mapped[int] = mapped_column(Integer)
    sex: Mapped[str] = mapped_column(String(12))
    date_of_birth: Mapped[date | None] = mapped_column(Date, nullable=True)
    centre_id: Mapped[int] = mapped_column(ForeignKey("centres.id"), index=True)
    caregiver_language: Mapped[str] = mapped_column(String(30), default="Hindi")
    last_service_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    centre: Mapped[Centre] = relationship(back_populates="children")
    growth_records: Mapped[list["GrowthRecord"]] = relationship(back_populates="child", cascade="all, delete-orphan")


class GrowthRecord(Base):
    __tablename__ = "growth_records"
    __table_args__ = (UniqueConstraint("child_id", "measured_on", name="uq_child_measurement_date"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    child_id: Mapped[int] = mapped_column(ForeignKey("children.id"), index=True)
    measured_on: Mapped[date] = mapped_column(Date, index=True)
    weight_kg: Mapped[float] = mapped_column(Float)
    height_cm: Mapped[float | None] = mapped_column(Float, nullable=True)
    measurement_position: Mapped[str | None] = mapped_column(String(20), nullable=True)
    device_resolution_kg: Mapped[float] = mapped_column(Float, default=0.1)
    z_score_wfa: Mapped[float | None] = mapped_column(Float, nullable=True)
    z_score_wfh: Mapped[float | None] = mapped_column(Float, nullable=True)
    who_implausible: Mapped[bool] = mapped_column(Boolean, default=False)
    velocity_implausible: Mapped[bool] = mapped_column(Boolean, default=False)
    validation_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    who_reference_version: Mapped[str | None] = mapped_column(String(120), nullable=True)
    entered_by: Mapped[str] = mapped_column(String(80), default="Demo field worker")
    note: Mapped[str | None] = mapped_column(Text, nullable=True)

    child: Mapped[Child] = relationship(back_populates="growth_records")


class ActionTask(Base):
    __tablename__ = "action_tasks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    case_code: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    child_id: Mapped[int] = mapped_column(ForeignKey("children.id"), index=True)
    centre_id: Mapped[int] = mapped_column(ForeignKey("centres.id"), index=True)
    tier: Mapped[str] = mapped_column(String(16), default="AMBER")
    title: Mapped[str] = mapped_column(String(180))
    reason: Mapped[str] = mapped_column(Text)
    owner_role: Mapped[str] = mapped_column(String(80), default="AWW + ASHA")
    owner_name: Mapped[str] = mapped_column(String(120), default="Field team")
    escalation_level: Mapped[int] = mapped_column(Integer, default=0)
    escalated_to: Mapped[str | None] = mapped_column(String(120), nullable=True)
    due_date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(30), default="OPEN")
    closure_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    referral_status: Mapped[str] = mapped_column(String(30), default="NOT_REQUIRED")
    facility_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    referral_reference: Mapped[str | None] = mapped_column(String(80), nullable=True)
    referral_acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    follow_up_due: Mapped[date | None] = mapped_column(Date, nullable=True)
    follow_up_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class ForecastSnapshot(Base):
    __tablename__ = "forecast_snapshots"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    child_id: Mapped[int] = mapped_column(ForeignKey("children.id"), index=True)
    generated_on: Mapped[date] = mapped_column(Date)
    target_on: Mapped[date] = mapped_column(Date)
    horizon_days: Mapped[int] = mapped_column(Integer)
    expected_weight_kg: Mapped[float] = mapped_column(Float)
    lower_weight_kg: Mapped[float] = mapped_column(Float)
    upper_weight_kg: Mapped[float] = mapped_column(Float)
    model_version: Mapped[str] = mapped_column(String(60), default="trend-conformal-demo-v2")
    calibration_status: Mapped[str] = mapped_column(String(60), default="SYNTHETIC_BACKTEST_ONLY")


class DcsSnapshot(Base):
    __tablename__ = "dcs_snapshots"
    __table_args__ = (UniqueConstraint("centre_id", "snapshot_month", name="uq_centre_dcs_month"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    centre_id: Mapped[int] = mapped_column(ForeignKey("centres.id"), index=True)
    snapshot_month: Mapped[str] = mapped_column(String(7), index=True)
    score: Mapped[float | None] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(String(40))
    components_json: Mapped[str] = mapped_column(Text, default="{}")
    notes_json: Mapped[str] = mapped_column(Text, default="{}")
    record_count: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
