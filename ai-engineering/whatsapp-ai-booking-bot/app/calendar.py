"""Opening hours, free-slot search and validated booking on top of the store."""

from __future__ import annotations

from datetime import date, datetime, time, timedelta
from typing import Iterable
from zoneinfo import ZoneInfo

from .store import Appointment, SlotTaken, Store


class InvalidSlot(ValueError):
    """The requested time is not a bookable slot (closed, in the past, off-grid)."""


class Calendar:
    def __init__(
        self,
        store: Store,
        tz: str,
        open_hour: int,
        close_hour: int,
        slot_minutes: int,
        open_weekdays: Iterable[int],
        closed_dates: Iterable[date] = (),
        horizon_days: int = 21,
    ):
        if not 0 <= open_hour < close_hour <= 24:
            raise ValueError("opening hours must satisfy 0 <= open < close <= 24")
        self.store = store
        self.tz = ZoneInfo(tz)
        self.open_hour = open_hour
        self.close_hour = close_hour
        self.slot = timedelta(minutes=slot_minutes)
        self.open_weekdays = set(open_weekdays)
        self.closed_dates = set(closed_dates)
        self.horizon_days = horizon_days

    def is_open(self, day: date) -> bool:
        return day.weekday() in self.open_weekdays and day not in self.closed_dates

    def _grid(self, day: date) -> list[datetime]:
        start = datetime.combine(day, time(self.open_hour), tzinfo=self.tz)
        end = datetime.combine(day, time(0), tzinfo=self.tz) + timedelta(hours=self.close_hour)
        slots, cur = [], start
        while cur + self.slot <= end:
            slots.append(cur)
            cur += self.slot
        return slots

    def free_slots(self, day: date, now: datetime) -> list[datetime]:
        if not self.is_open(day):
            return []
        grid = self._grid(day)
        if not grid:
            return []
        taken = {a.start for a in self.store.booked_between(grid[0], grid[-1] + self.slot)}
        return [s for s in grid if s > now and s not in taken]

    def next_available(self, now: datetime, from_day: date | None = None, limit: int = 5) -> tuple[date | None, list[datetime]]:
        day = from_day or now.astimezone(self.tz).date()
        last = now.astimezone(self.tz).date() + timedelta(days=self.horizon_days)
        while day <= last:
            slots = self.free_slots(day, now)
            if slots:
                return day, slots[:limit]
            day += timedelta(days=1)
        return None, []

    def validate(self, start: datetime, now: datetime) -> datetime:
        local = start.astimezone(self.tz)
        if local <= now:
            raise InvalidSlot("That time has already passed.")
        if local.date() > now.astimezone(self.tz).date() + timedelta(days=self.horizon_days):
            raise InvalidSlot(f"We take bookings up to {self.horizon_days} days ahead.")
        if not self.is_open(local.date()):
            raise InvalidSlot("We're closed that day.")
        if local not in self._grid(local.date()):
            raise InvalidSlot("That time isn't one of our appointment slots.")
        return local

    def book(self, wa_id: str, name: str | None, service: str, start: datetime, now: datetime) -> Appointment:
        local = self.validate(start, now)
        return self.store.book(wa_id, name, service, local, local + self.slot)

    def reschedule(self, appointment_id: int, start: datetime, now: datetime) -> Appointment:
        local = self.validate(start, now)
        return self.store.reschedule(appointment_id, local, local + self.slot)


__all__ = ["Calendar", "InvalidSlot", "SlotTaken"]
