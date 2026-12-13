from datetime import date
from pydantic import BaseModel, ConfigDict, Field


class TaskStatusUpdate(BaseModel):
    status: str = Field(pattern="^(OPEN|IN_PROGRESS|COMPLETED|REFERRED|VERIFIED|OVERDUE)$")
    closure_note: str | None = Field(default=None, max_length=1000)


class ReferralUpdate(BaseModel):
    status: str = Field(pattern="^(NOT_REQUIRED|PREPARING|REFERRED|ACKNOWLEDGED|FOLLOW_UP|CLOSED)$")
    facility_name: str | None = Field(default=None, max_length=160)
    referral_reference: str | None = Field(default=None, max_length=80)
    follow_up_due: date | None = None
    follow_up_note: str | None = Field(default=None, max_length=1000)


class GrowthRecordCreate(BaseModel):
    measured_on: date
    weight_kg: float = Field(gt=0, le=40)
    height_cm: float | None = Field(default=None, gt=0, le=130)
    measurement_position: str | None = Field(default=None, pattern="^(recumbent|standing)$")
    device_resolution_kg: float = Field(default=0.1, gt=0, le=1)
    z_score_wfa: float | None = Field(default=None, ge=-20, le=20)
    z_score_wfh: float | None = Field(default=None, ge=-20, le=20)


class TaskOut(BaseModel):
    id: int
    case_code: str
    child_id: int
    child_pseudonym: str
    centre_name: str
    centre_code: str
    district: str
    tier: str
    title: str
    reason: str
    owner_role: str
    owner_name: str
    escalation_level: int
    escalated_to: str | None
    due_date: date
    status: str
    closure_note: str | None
    referral_status: str
    facility_name: str | None
    referral_reference: str | None
    referral_acknowledged_at: str | None
    follow_up_due: date | None
    follow_up_note: str | None


class SimulationRequest(BaseModel):
    additional_supervisors: int = Field(default=0, ge=0, le=20)
    additional_devices: int = Field(default=0, ge=0, le=50)
    field_hours_per_day: float = Field(default=4, ge=1, le=10)
    facility_slots_per_day: int = Field(default=8, ge=1, le=100)
    simulation_days: int = Field(default=30, ge=7, le=90)
