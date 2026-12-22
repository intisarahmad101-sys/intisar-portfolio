"""Business-hours calendar: free slots, validation and booking."""

from __future__ import annotations

import re
from datetime import date, datetime, time, timedelta
from typing import Callable
from zoneinfo import ZoneInfo

from .config import Business
from .db import Database, utc_text

WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]


class InvalidSlot(ValueError):
    pass


def ordinal(n: int) -> str:
    suffix = "th" if 11 <= n % 100 <= 13 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


def spoken_time(dt: datetime) -> str:
    """9 AM, 10:30 AM: how a person says it, which voice agents read out better."""
    hour = dt.hour % 12 or 12
    minutes = f":{dt.minute:02d}" if dt.minute else ""
    return f"{hour}{minutes} {'AM' if dt.hour < 12 else 'PM'}"


def spoken_day(d: date) -> str:
    return f"{d.strftime('%A')}, {d.strftime('%B')} {ordinal(d.day)}"


class Scheduler:
    def __init__(self, db: Database, business: Business, now: Callable[[], datetime], horizon_days: int = 21):
        self.db = db
        self.biz = business
        self.tz = ZoneInfo(business.timezone)
        self.slot = timedelta(minutes=business.slot_minutes)
        self.now = now
        self.horizon_days = horizon_days

    def local_now(self) -> datetime:
        return self.now().astimezone(self.tz)

    def is_open_day(self, d: date) -> bool:
        return d.weekday() in self.biz.open_weekdays and d not in self.biz.closed_dates

    def is_open_now(self) -> bool:
        n = self.local_now()
        return self.is_open_day(n.date()) and self.biz.open_hour <= n.hour < self.biz.close_hour

    def next_opening(self) -> datetime | None:
        d = self.local_now().date()
        for _ in range(self.horizon_days):
            opening = datetime.combine(d, time(self.biz.open_hour), tzinfo=self.tz)
            if self.is_open_day(d) and opening > self.local_now():
                return opening
            d += timedelta(days=1)
        return None

    def parse_day(self, text: str | None) -> date | None:
        """Accepts YYYY-MM-DD, today, tomorrow or a weekday name (next occurrence)."""
        if not text:
            return None
        t = text.strip().lower()
        today = self.local_now().date()
        if t == "today":
            return today
        if t == "tomorrow":
            return today + timedelta(days=1)
        for i, name in enumerate(WEEKDAYS):
            if re.search(rf"\b{name}\b", t):
                return today + timedelta(days=((i - today.weekday()) % 7) or 7)
        try:
            return date.fromisoformat(t[:10])
        except ValueError:
            return None

    def parse_start(self, text: str) -> datetime:
        try:
            dt = datetime.fromisoformat(text.strip().replace("Z", "+00:00"))
        except ValueError as exc:
            raise InvalidSlot("I couldn't understand that time.") from exc
        return dt.replace(tzinfo=self.tz) if dt.tzinfo is None else dt.astimezone(self.tz)

    def _grid(self, d: date) -> list[datetime]:
        cur = datetime.combine(d, time(self.biz.open_hour), tzinfo=self.tz)
        end = datetime.combine(d, time(0), tzinfo=self.tz) + timedelta(hours=self.biz.close_hour)
        out = []
        while cur + self.slot <= end:
            out.append(cur)
            cur += self.slot
        return out

    def free_slots(self, d: date, part_of_day: str = "any") -> list[datetime]:
        if not self.is_open_day(d):
            return []
        grid = self._grid(d)
        if not grid:
            return []
        taken = self.db.booked_starts(grid[0], grid[-1] + self.slot)
        now = self.local_now()
        slots = [s for s in grid if s > now and utc_text(s) not in taken]
        if part_of_day == "morning":
            slots = [s for s in slots if s.hour < 12]
        elif part_of_day == "afternoon":
            slots = [s for s in slots if s.hour >= 12]
        return slots

    def next_available(self, from_day: date, part_of_day: str = "any") -> tuple[date | None, list[datetime]]:
        last = self.local_now().date() + timedelta(days=self.horizon_days)
        d = from_day
        while d <= last:
            slots = self.free_slots(d, part_of_day)
            if slots:
                return d, slots
            d += timedelta(days=1)
        return None, []

    def validate(self, start: datetime) -> datetime:
        local = start.astimezone(self.tz)
        if local <= self.local_now():
            raise InvalidSlot("That time has already passed.")
        if local.date() > self.local_now().date() + timedelta(days=self.horizon_days):
            raise InvalidSlot(f"We only book up to {self.horizon_days} days ahead.")
        if not self.is_open_day(local.date()) or local not in self._grid(local.date()):
            raise InvalidSlot("That isn't one of our open appointment times.")
        return local

    def book(self, call_id: str | None, name: str, phone: str, service: str, start: datetime, notes: str | None) -> dict:
        local = self.validate(start)
        return self.db.insert_appointment(call_id, name, phone, service, local, local + self.slot, notes)
