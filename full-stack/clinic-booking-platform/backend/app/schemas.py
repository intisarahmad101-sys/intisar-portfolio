from datetime import date, datetime, timezone

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from .models import Role, Status


class RegisterIn(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    phone: str = Field(pattern=r"^\+?[0-9 ]{7,20}$")
    password: str = Field(min_length=8, max_length=128)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    email: str
    full_name: str
    role: Role


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class DoctorOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    specialty: str
    slot_minutes: int
    fee: int


class SlotsOut(BaseModel):
    doctor_id: int
    day: date
    slots: list[datetime]


class BookIn(BaseModel):
    doctor_id: int
    start_at: datetime
    reason: str = Field(default="", max_length=500)


class AppointmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    start_at: datetime
    end_at: datetime
    status: Status
    reason: str
    doctor: DoctorOut
    patient: UserOut

    @field_validator("start_at", "end_at")
    @classmethod
    def _utc(cls, v: datetime) -> datetime:
        return v if v.tzinfo else v.replace(tzinfo=timezone.utc)


class StatusIn(BaseModel):
    status: Status


class StatsOut(BaseModel):
    day: date
    booked: int
    completed: int
    no_show: int
    cancelled: int
    expected_revenue: int
    utilisation_pct: float
