"""Technician calendar used by the AI receptionist: 2-hour arrival windows, Mon-Sat."""
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from .compliance import TZ
from .db import Booking, as_utc

WINDOWS = [time(8), time(10), time(12), time(14), time(16)]


def free_windows(db: Session, day: date, now: datetime) -> list[datetime]:
    if day.weekday() == 6:
        return []
    starts = [datetime.combine(day, t, TZ) for t in WINDOWS]
    # stored in UTC (SQLite keeps wall-clock values only), so compare in UTC
    lo, hi = starts[0].astimezone(timezone.utc), (starts[-1] + timedelta(hours=2)).astimezone(timezone.utc)
    taken = {as_utc(b).astimezone(TZ) for b in db.scalars(
        select(Booking.start_at).where(Booking.start_at >= lo, Booking.start_at < hi))}
    return [s for s in starts if s not in taken and s > now + timedelta(hours=1)]


def speakable(dt: datetime) -> str:
    local = dt.astimezone(TZ)
    end = local + timedelta(hours=2)
    return f"{local:%A %B} {local.day}, between {local:%-I} and {end:%-I %p}".replace("AM", "a.m.").replace("PM", "p.m.")
