from datetime import datetime, date
from sqlalchemy import (
    String,
    Integer,
    Float,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Text,
    UniqueConstraint,
    Index,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from .database import Base
from .timeutils import utcnow


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(512))
    full_name: Mapped[str] = mapped_column(String(160), default="")
    role: Mapped[str] = mapped_column(String(30), default="worker", index=True)
    centre_id: Mapped[int | None] = mapped_column(
        ForeignKey("centres.id"), nullable=True
    )
    scope_district: Mapped[str | None] = mapped_column(String(120), nullable=True)
    scope_block: Mapped[str | None] = mapped_column(String(120), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Centre(Base):
    __tablename__ = "centres"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(160))
    district: Mapped[str] = mapped_column(String(120), default="Nandurbar")
    state: Mapped[str] = mapped_column(String(120), default="Maharashtra")
    block_name: Mapped[str] = mapped_column(String(120), default="Demonstration block")
    map_x: Mapped[float] = mapped_column(Float, default=0.0)
    map_y: Mapped[float] = mapped_column(Float, default=0.0)
    enrolled_children: Mapped[int] = mapped_column(Integer, default=0)
    aww_count: Mapped[int] = mapped_column(Integer, default=1)
    asha_count: Mapped[int] = mapped_column(Integer, default=1)
    anm_count: Mapped[int] = mapped_column(Integer, default=1)
    operational_awc: Mapped[bool] = mapped_column(Boolean, default=True)
    provenance: Mapped[str] = mapped_column(String(40), default="synthetic_demo")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    children = relationship("Child", back_populates="centre")


class Child(Base):
    __tablename__ = "children"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    pseudonymous_id: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    centre_id: Mapped[int] = mapped_column(ForeignKey("centres.id"), index=True)
    birth_date: Mapped[date] = mapped_column(Date)
    sex: Mapped[str] = mapped_column(String(12))
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    provenance: Mapped[str] = mapped_column(String(40), default="synthetic_demo")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    centre = relationship("Centre", back_populates="children")
    measurements = relationship(
        "Measurement", back_populates="child", cascade="all, delete-orphan"
    )


class Measurement(Base):
    __tablename__ = "measurements"
    __table_args__ = (
        UniqueConstraint(
            "child_id", "measurement_date", name="uq_child_measurement_date"
        ),
        Index("ix_measurement_centre_date", "centre_id", "measurement_date"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    child_id: Mapped[int] = mapped_column(ForeignKey("children.id"), index=True)
    centre_id: Mapped[int] = mapped_column(ForeignKey("centres.id"), index=True)
    measurement_date: Mapped[date] = mapped_column(Date, index=True)
    weight_kg: Mapped[float] = mapped_column(Float)
    height_cm: Mapped[float | None] = mapped_column(Float, nullable=True)
    device_resolution_kg: Mapped[float | None] = mapped_column(Float, nullable=True)
    source: Mapped[str] = mapped_column(String(80), default="manual_entry")
    provenance: Mapped[str] = mapped_column(String(40), default="synthetic_demo")
    valid: Mapped[bool] = mapped_column(Boolean, default=True)
    flags_json: Mapped[str] = mapped_column(Text, default="[]")
    recorded_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.id"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    child = relationship("Child", back_populates="measurements")


class DCSMonthly(Base):
    __tablename__ = "dcs_monthly"
    __table_args__ = (UniqueConstraint("centre_id", "period", name="uq_centre_period"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    centre_id: Mapped[int] = mapped_column(ForeignKey("centres.id"), index=True)
    period: Mapped[str] = mapped_column(String(7), index=True)
    score: Mapped[float | None] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(String(40), default="insufficient_data")
    components_json: Mapped[str] = mapped_column(Text, default="{}")
    flags_json: Mapped[str] = mapped_column(Text, default="[]")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Action(Base):
    __tablename__ = "actions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    child_id: Mapped[int] = mapped_column(ForeignKey("children.id"), index=True)
    centre_id: Mapped[int] = mapped_column(ForeignKey("centres.id"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text, default="")
    severity: Mapped[str] = mapped_column(String(20), default="amber", index=True)
    owner_role: Mapped[str] = mapped_column(String(30), default="worker")
    owner_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id"), nullable=True
    )
    due_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="open", index=True)
    escalation_level: Mapped[int] = mapped_column(Integer, default=0)
    provenance: Mapped[str] = mapped_column(String(40), default="synthetic_demo")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=utcnow, onupdate=utcnow
    )


class Referral(Base):
    __tablename__ = "referrals"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    child_id: Mapped[int] = mapped_column(ForeignKey("children.id"), index=True)
    centre_id: Mapped[int] = mapped_column(ForeignKey("centres.id"), index=True)
    facility_name: Mapped[str] = mapped_column(String(180))
    reason: Mapped[str] = mapped_column(String(300))
    status: Mapped[str] = mapped_column(String(30), default="referred", index=True)
    referred_on: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    followup_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    outcome_note: Mapped[str] = mapped_column(Text, default="")
    provenance: Mapped[str] = mapped_column(String(40), default="synthetic_demo")


class DistrictMetric(Base):
    __tablename__ = "district_metrics"
    __table_args__ = (
        UniqueConstraint(
            "district_code", "period", "indicator", "source", name="uq_district_metric"
        ),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    district: Mapped[str] = mapped_column(String(120), index=True)
    district_code: Mapped[str] = mapped_column(String(30), index=True)
    period: Mapped[str] = mapped_column(String(7), index=True)
    indicator: Mapped[str] = mapped_column(String(100), index=True)
    value: Mapped[float] = mapped_column(Float)
    unit: Mapped[str] = mapped_column(String(40), default="count")
    source: Mapped[str] = mapped_column(String(180))
    source_url: Mapped[str] = mapped_column(Text, default="")
    provenance: Mapped[str] = mapped_column(String(40), default="public_aggregate")
    imported_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    event: Mapped[str] = mapped_column(String(100))
    entity_type: Mapped[str] = mapped_column(String(80))
    entity_id: Mapped[str] = mapped_column(String(80), default="")
    detail: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)


class Pregnancy(Base):
    __tablename__ = "pregnancies"
    __table_args__ = (UniqueConstraint("centre_id", "code", name="uq_pregnancy_code"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    code: Mapped[str] = mapped_column(String(40))
    centre_id: Mapped[int] = mapped_column(ForeignKey("centres.id"), index=True)
    child_id: Mapped[int | None] = mapped_column(ForeignKey("children.id"))
    registered_on: Mapped[date] = mapped_column(Date)
    expected_on: Mapped[date] = mapped_column(Date)
    assigned_to: Mapped[str | None] = mapped_column(String(20))
    due: Mapped[date | None] = mapped_column(Date, index=True)
    revision: Mapped[int] = mapped_column(Integer, default=1)
    provenance: Mapped[str] = mapped_column(String(40))
    events = relationship("CareEvent", order_by="CareEvent.id", lazy="selectin")


class CareEvent(Base):
    __tablename__ = "care_events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    pregnancy_id: Mapped[str] = mapped_column(ForeignKey("pregnancies.id"), index=True)
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    role: Mapped[str] = mapped_column(String(20))
    service: Mapped[str] = mapped_column(String(24))
    performed_on: Mapped[date] = mapped_column(Date)
    note: Mapped[str] = mapped_column(String(500))
    assigned_to: Mapped[str | None] = mapped_column(String(20))
    due: Mapped[date | None] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class SyncReceipt(Base):
    __tablename__ = "sync_receipts"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    request_id: Mapped[str] = mapped_column(String(36), primary_key=True)
    digest: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class DigitalMCPCard(Base):
    """Worker-verified digital copy of a physical Mother and Child Protection card."""

    __tablename__ = "digital_mcp_cards"
    __table_args__ = (
        Index("ix_mcp_card_centre_type_updated", "centre_id", "record_type", "updated_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    centre_id: Mapped[int] = mapped_column(ForeignKey("centres.id"), index=True)
    record_type: Mapped[str] = mapped_column(String(16), index=True)
    card_number: Mapped[str | None] = mapped_column(String(80), nullable=True, index=True)
    linked_pregnancy_id: Mapped[str | None] = mapped_column(
        ForeignKey("pregnancies.id"), nullable=True, index=True
    )
    data_json: Mapped[str] = mapped_column(Text, default="{}")
    verified_fields_json: Mapped[str] = mapped_column(Text, default="[]")
    verified_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    verified_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)
    provenance: Mapped[str] = mapped_column(String(40), default="field_entry")
