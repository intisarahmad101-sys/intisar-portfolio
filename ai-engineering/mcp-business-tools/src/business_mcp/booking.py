"""Booking domain logic, kept separate from the MCP layer so it is easy to test."""
from __future__ import annotations

import re
import sqlite3
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta

OPEN, CLOSE = time(8, 0), time(18, 0)

SERVICES = {
    "ac-repair": ("AC repair", 120, 89),
    "furnace-tuneup": ("Furnace tune-up", 60, 129),
    "duct-cleaning": ("Duct cleaning", 180, 349),
    "estimate": ("New system estimate", 60, 0),
}

SCHEMA = """
CREATE TABLE IF NOT EXISTS customers (id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers(id),
  service TEXT NOT NULL, starts_at TEXT NOT NULL, ends_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'booked', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS bookings_starts ON bookings(starts_at);
"""


class BookingError(ValueError):
    """Raised with a message that tells the caller how to fix the request."""


def normalise_phone(raw: str) -> str:
    digits = re.sub(r"\D", "", raw)
    if len(digits) == 10:
        digits = "1" + digits
    if len(digits) != 11 or not digits.startswith("1"):
        raise BookingError("Phone must be a 10-digit US number, for example 555-201-4433.")
    return f"+{digits}"


@dataclass
class Slot:
    start: datetime
    end: datetime

    def as_dict(self) -> dict:
        return {"start": self.start.isoformat(timespec="minutes"), "end": self.end.isoformat(timespec="minutes")}


class BookingService:
    def __init__(self, path: str = ":memory:", now: callable = datetime.now):
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(SCHEMA)
        self.now = now

    def services(self) -> list[dict]:
        return [{"code": k, "name": n, "minutes": m, "price_usd": p} for k, (n, m, p) in SERVICES.items()]

    def _service(self, code: str) -> tuple[str, int, int]:
        if code not in SERVICES:
            raise BookingError(f"Unknown service '{code}'. Choose one of: {', '.join(SERVICES)}.")
        return SERVICES[code]

    def _busy(self, day: date) -> list[tuple[datetime, datetime]]:
        rows = self.db.execute(
            "SELECT starts_at, ends_at FROM bookings WHERE status='booked' AND date(starts_at)=?", (day.isoformat(),)
        ).fetchall()
        return [(datetime.fromisoformat(r[0]), datetime.fromisoformat(r[1])) for r in rows]

    def availability(self, day: str, service: str, step_minutes: int = 30) -> list[dict]:
        try:
            d = date.fromisoformat(day)
        except ValueError as e:
            raise BookingError("Date must look like 2026-12-01.") from e
        if d.weekday() == 6:
            return []
        _, minutes, _ = self._service(service)
        busy = self._busy(d)
        out, t = [], datetime.combine(d, OPEN)
        end_of_day = datetime.combine(d, CLOSE)
        while t + timedelta(minutes=minutes) <= end_of_day:
            s = Slot(t, t + timedelta(minutes=minutes))
            if s.start > self.now() and all(s.end <= b0 or s.start >= b1 for b0, b1 in busy):
                out.append(s.as_dict())
            t += timedelta(minutes=step_minutes)
        return out

    def book(self, name: str, phone: str, service: str, start: str) -> dict:
        if not name.strip():
            raise BookingError("Customer name is required.")
        phone = normalise_phone(phone)
        label, minutes, price = self._service(service)
        try:
            s = datetime.fromisoformat(start)
        except ValueError as e:
            raise BookingError("Start must look like 2026-12-01T10:00.") from e
        free = {x["start"] for x in self.availability(s.date().isoformat(), service)}
        if s.isoformat(timespec="minutes") not in free:
            nxt = sorted(free)[:3]
            raise BookingError("That time is not free. " + (f"Nearest free starts: {', '.join(nxt)}." if nxt else "Try another day."))
        cur = self.db.cursor()
        cur.execute("INSERT INTO customers(name, phone) VALUES(?,?) ON CONFLICT(phone) DO UPDATE SET name=excluded.name", (name.strip(), phone))
        cid = cur.execute("SELECT id FROM customers WHERE phone=?", (phone,)).fetchone()[0]
        end = s + timedelta(minutes=minutes)
        cur.execute("INSERT INTO bookings(customer_id, service, starts_at, ends_at) VALUES(?,?,?,?)",
                    (cid, service, s.isoformat(timespec="minutes"), end.isoformat(timespec="minutes")))
        self.db.commit()
        return {"booking_id": cur.lastrowid, "service": label, "start": s.isoformat(timespec="minutes"),
                "end": end.isoformat(timespec="minutes"), "price_usd": price, "phone": phone}

    def cancel(self, booking_id: int, phone: str) -> dict:
        phone = normalise_phone(phone)
        row = self.db.execute(
            "SELECT b.id, b.status FROM bookings b JOIN customers c ON c.id=b.customer_id WHERE b.id=? AND c.phone=?",
            (booking_id, phone)).fetchone()
        if not row:
            raise BookingError("No booking with that number for this phone. Check both and try again.")
        if row["status"] == "cancelled":
            return {"booking_id": booking_id, "status": "already cancelled"}
        self.db.execute("UPDATE bookings SET status='cancelled' WHERE id=?", (booking_id,))
        self.db.commit()
        return {"booking_id": booking_id, "status": "cancelled"}

    def customer(self, phone: str) -> dict:
        phone = normalise_phone(phone)
        c = self.db.execute("SELECT id, name FROM customers WHERE phone=?", (phone,)).fetchone()
        if not c:
            return {"found": False, "phone": phone}
        rows = self.db.execute("SELECT id, service, starts_at, status FROM bookings WHERE customer_id=? ORDER BY starts_at DESC LIMIT 10", (c["id"],)).fetchall()
        return {"found": True, "name": c["name"], "phone": phone, "bookings": [dict(r) for r in rows]}
