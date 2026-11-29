from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .models import Appointment, Doctor, Status

TZ = ZoneInfo(settings.clinic_tz)
UTC = ZoneInfo("UTC")


def to_db(dt: datetime) -> datetime:
    """All timestamps are stored in UTC; slots are shown in the clinic's own time zone."""
    return dt.astimezone(UTC)


def day_bounds(day: date) -> tuple[datetime, datetime]:
    """UTC bounds of one calendar day in the clinic's time zone."""
    start = datetime.combine(day, time(0), TZ)
    return to_db(start), to_db(start + timedelta(days=1))


def all_slots(doctor: Doctor, day: date) -> list[datetime]:
    if day.weekday() == 6:  # Sunday closed
        return []
    cur = datetime.combine(day, time(settings.open_hour), TZ)
    end = datetime.combine(day, time(settings.close_hour), TZ)
    step = timedelta(minutes=doctor.slot_minutes)
    out = []
    while cur + step <= end:
        out.append(cur)
        cur += step
    return out


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def taken_starts(db: Session, doctor_id: int, day: date) -> set[datetime]:
    lo, hi = day_bounds(day)
    rows = db.scalars(
        select(Appointment.start_at).where(
            Appointment.doctor_id == doctor_id,
            Appointment.status != Status.cancelled,
            Appointment.start_at >= lo,
            Appointment.start_at < hi,
        )
    )
    return {_aware(r).astimezone(TZ) for r in rows}


def free_slots(db: Session, doctor: Doctor, day: date, now: datetime | None = None) -> list[datetime]:
    now = now or datetime.now(TZ)
    taken = taken_starts(db, doctor.id, day)
    return [s for s in all_slots(doctor, day) if s not in taken and s > now]
