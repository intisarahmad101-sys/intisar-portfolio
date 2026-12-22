"""SQLite persistence: idempotency keys, conversation state, appointments, handoffs."""

from __future__ import annotations

import json
import secrets
import sqlite3
import threading
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

SCHEMA = """
CREATE TABLE IF NOT EXISTS processed_messages (
    message_id  TEXT PRIMARY KEY,
    wa_id       TEXT NOT NULL,
    received_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS conversations (
    wa_id      TEXT PRIMARY KEY,
    name       TEXT,
    state      TEXT NOT NULL DEFAULT 'idle',
    context    TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS appointments (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    ref        TEXT NOT NULL UNIQUE,
    wa_id      TEXT NOT NULL,
    name       TEXT,
    service    TEXT NOT NULL,
    start_utc  TEXT NOT NULL,
    end_utc    TEXT NOT NULL,
    status     TEXT NOT NULL DEFAULT 'booked',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
-- The database, not the application, guarantees a slot is never double-booked.
CREATE UNIQUE INDEX IF NOT EXISTS uq_booked_slot ON appointments(start_utc) WHERE status = 'booked';
CREATE INDEX IF NOT EXISTS ix_appointments_wa ON appointments(wa_id, status, start_utc);
CREATE TABLE IF NOT EXISTS handoffs (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    wa_id        TEXT NOT NULL,
    name         TEXT,
    reason       TEXT NOT NULL,
    status       TEXT NOT NULL DEFAULT 'open',
    created_at   TEXT NOT NULL,
    resolved_at  TEXT
);
CREATE TABLE IF NOT EXISTS message_log (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    wa_id     TEXT NOT NULL,
    direction TEXT NOT NULL,
    body      TEXT NOT NULL,
    at        TEXT NOT NULL
);
"""


class SlotTaken(Exception):
    """Raised when another booking already holds the requested slot."""


def _utcnow() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def to_utc_text(dt: datetime) -> str:
    if dt.tzinfo is None:
        raise ValueError("datetimes must be timezone-aware")
    return dt.astimezone(timezone.utc).isoformat(timespec="seconds")


@dataclass
class Conversation:
    wa_id: str
    name: str | None = None
    state: str = "idle"
    context: dict[str, Any] = field(default_factory=dict)


@dataclass
class Appointment:
    id: int
    ref: str
    wa_id: str
    name: str | None
    service: str
    start: datetime
    end: datetime
    status: str


@dataclass
class Handoff:
    id: int
    wa_id: str
    name: str | None
    reason: str
    status: str
    created_at: str
    resolved_at: str | None


class Store:
    def __init__(self, path: str = ":memory:"):
        self._conn = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self._conn.row_factory = sqlite3.Row
        self._lock = threading.RLock()
        with self._lock:
            self._conn.execute("PRAGMA journal_mode=WAL")
            self._conn.executescript(SCHEMA)

    def close(self) -> None:
        self._conn.close()

    # ---- idempotency -------------------------------------------------------
    def mark_processed(self, message_id: str, wa_id: str) -> bool:
        """Record a message id. Returns False if it was already processed (a webhook retry)."""
        with self._lock:
            cur = self._conn.execute(
                "INSERT OR IGNORE INTO processed_messages(message_id, wa_id, received_at) VALUES (?,?,?)",
                (message_id, wa_id, _utcnow()),
            )
            return cur.rowcount == 1

    # ---- conversations -----------------------------------------------------
    def get_conversation(self, wa_id: str) -> Conversation:
        with self._lock:
            row = self._conn.execute("SELECT * FROM conversations WHERE wa_id=?", (wa_id,)).fetchone()
        if row is None:
            return Conversation(wa_id=wa_id)
        return Conversation(row["wa_id"], row["name"], row["state"], json.loads(row["context"]))

    def save_conversation(self, conv: Conversation) -> None:
        with self._lock:
            self._conn.execute(
                """INSERT INTO conversations(wa_id, name, state, context, updated_at) VALUES (?,?,?,?,?)
                   ON CONFLICT(wa_id) DO UPDATE SET name=excluded.name, state=excluded.state,
                   context=excluded.context, updated_at=excluded.updated_at""",
                (conv.wa_id, conv.name, conv.state, json.dumps(conv.context), _utcnow()),
            )

    # ---- appointments ------------------------------------------------------
    def _row_to_appt(self, row: sqlite3.Row) -> Appointment:
        return Appointment(
            id=row["id"],
            ref=row["ref"],
            wa_id=row["wa_id"],
            name=row["name"],
            service=row["service"],
            start=datetime.fromisoformat(row["start_utc"]),
            end=datetime.fromisoformat(row["end_utc"]),
            status=row["status"],
        )

    def book(self, wa_id: str, name: str | None, service: str, start: datetime, end: datetime) -> Appointment:
        ref = "BK-" + secrets.token_hex(3).upper()
        now = _utcnow()
        with self._lock:
            try:
                cur = self._conn.execute(
                    """INSERT INTO appointments(ref, wa_id, name, service, start_utc, end_utc, status, created_at, updated_at)
                       VALUES (?,?,?,?,?,?,'booked',?,?)""",
                    (ref, wa_id, name, service, to_utc_text(start), to_utc_text(end), now, now),
                )
            except sqlite3.IntegrityError as exc:
                raise SlotTaken(str(exc)) from exc
            return self.get_appointment(cur.lastrowid)  # type: ignore[arg-type]

    def get_appointment(self, appointment_id: int) -> Appointment:
        with self._lock:
            row = self._conn.execute("SELECT * FROM appointments WHERE id=?", (appointment_id,)).fetchone()
        if row is None:
            raise KeyError(appointment_id)
        return self._row_to_appt(row)

    def reschedule(self, appointment_id: int, start: datetime, end: datetime) -> Appointment:
        with self._lock:
            try:
                self._conn.execute(
                    "UPDATE appointments SET start_utc=?, end_utc=?, updated_at=? WHERE id=? AND status='booked'",
                    (to_utc_text(start), to_utc_text(end), _utcnow(), appointment_id),
                )
            except sqlite3.IntegrityError as exc:
                raise SlotTaken(str(exc)) from exc
            return self.get_appointment(appointment_id)

    def cancel(self, appointment_id: int) -> Appointment:
        with self._lock:
            self._conn.execute(
                "UPDATE appointments SET status='cancelled', updated_at=? WHERE id=?", (_utcnow(), appointment_id)
            )
            return self.get_appointment(appointment_id)

    def upcoming_for(self, wa_id: str, now: datetime) -> list[Appointment]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM appointments WHERE wa_id=? AND status='booked' AND start_utc>=? ORDER BY start_utc",
                (wa_id, to_utc_text(now)),
            ).fetchall()
        return [self._row_to_appt(r) for r in rows]

    def booked_between(self, start: datetime, end: datetime) -> list[Appointment]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM appointments WHERE status='booked' AND start_utc>=? AND start_utc<? ORDER BY start_utc",
                (to_utc_text(start), to_utc_text(end)),
            ).fetchall()
        return [self._row_to_appt(r) for r in rows]

    # ---- human handoff -----------------------------------------------------
    def open_handoff(self, wa_id: str, name: str | None, reason: str) -> Handoff:
        with self._lock:
            existing = self._conn.execute(
                "SELECT id FROM handoffs WHERE wa_id=? AND status='open'", (wa_id,)
            ).fetchone()
            if existing:
                return self.get_handoff(existing["id"])
            cur = self._conn.execute(
                "INSERT INTO handoffs(wa_id, name, reason, status, created_at) VALUES (?,?,?,'open',?)",
                (wa_id, name, reason, _utcnow()),
            )
            return self.get_handoff(cur.lastrowid)  # type: ignore[arg-type]

    def get_handoff(self, handoff_id: int) -> Handoff:
        with self._lock:
            row = self._conn.execute("SELECT * FROM handoffs WHERE id=?", (handoff_id,)).fetchone()
        if row is None:
            raise KeyError(handoff_id)
        return Handoff(**dict(row))

    def list_handoffs(self, status: str | None = "open") -> list[Handoff]:
        sql, args = "SELECT * FROM handoffs", ()
        if status:
            sql, args = sql + " WHERE status=?", (status,)
        with self._lock:
            rows = self._conn.execute(sql + " ORDER BY id", args).fetchall()
        return [Handoff(**dict(r)) for r in rows]

    def resolve_handoff(self, handoff_id: int) -> Handoff:
        handoff = self.get_handoff(handoff_id)
        with self._lock:
            self._conn.execute(
                "UPDATE handoffs SET status='resolved', resolved_at=? WHERE id=?", (_utcnow(), handoff_id)
            )
            conv = self.get_conversation(handoff.wa_id)
            conv.state, conv.context = "idle", {}
            self.save_conversation(conv)
        return self.get_handoff(handoff_id)

    # ---- transcript --------------------------------------------------------
    def log_message(self, wa_id: str, direction: str, body: str) -> None:
        with self._lock:
            self._conn.execute(
                "INSERT INTO message_log(wa_id, direction, body, at) VALUES (?,?,?,?)",
                (wa_id, direction, body, _utcnow()),
            )

    def transcript(self, wa_id: str, limit: int = 20) -> list[dict[str, str]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT direction, body, at FROM message_log WHERE wa_id=? ORDER BY id DESC LIMIT ?", (wa_id, limit)
            ).fetchall()
        return [dict(r) for r in reversed(rows)]
