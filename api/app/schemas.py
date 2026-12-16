from pydantic import BaseModel, Field
from datetime import date


class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=200)


class CreateUserIn(BaseModel):
    email: str
    password: str = Field(min_length=12, max_length=200)
    full_name: str
    role: str
    centre_id: int | None = None
    scope_district: str | None = Field(default=None, max_length=120)
    scope_block: str | None = Field(default=None, max_length=120)


class MeasurementIn(BaseModel):
    measurement_date: date
    weight_kg: float = Field(gt=0, le=40)
    height_cm: float | None = Field(default=None, gt=30, le=140)
    device_resolution_kg: float | None = Field(default=None, gt=0, le=1)


class ReferralIn(BaseModel):
    child_id: int
    facility_name: str
    reason: str


class ReferralUpdateIn(BaseModel):
    status: str
    outcome_note: str = ""


class ActionUpdateIn(BaseModel):
    status: str
    note: str = ""


class SimulationIn(BaseModel):
    alerts_per_day: float = Field(default=8, ge=0.1, le=10000)
    workers: int = Field(default=5, ge=1, le=500)
    referral_slots: int = Field(default=1, ge=1, le=100)
    visit_duration_hours: float = Field(default=0.5, ge=0.05, le=24)
    round_trip_travel_hours: float = Field(default=1, ge=0, le=24)
    referral_processing_hours: float = Field(default=2, ge=0.05, le=240)
    referral_rate: float = Field(default=0.12, ge=0, le=0.9)
    urgent_share: float = Field(default=0.25, ge=0, le=1)
    sla_hours: float = Field(default=72, ge=0.5, le=720)
    horizon_days: int = Field(default=30, ge=1, le=365)
    provenance: str = "assumed"
    calibrated: bool = False
    district: str = Field(default="Demo district", max_length=120)


from typing import Literal


class MCPCardIn(BaseModel):
    expected_updated_at: str | None = None
    centre_id: int
    record_type: Literal["maternal", "child"]
    data: dict[str, str] = Field(default_factory=dict)
    verified_fields: list[str] = Field(default_factory=list)
    worker_confirmed: bool = False
    linked_pregnancy_id: str | None = None
