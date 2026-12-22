"""SQLite storage for appointments, messages, calls, tool-call results and the CRM outbox."""

from __future__ import annotations

import json
import secrets
import sqlite3
import threading
from datetime import datetime, timezone
from typing import Any

SCHEMA = """
CREATE TABLE IF NOT EXISTS appointments (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    ref        TEXT NOT NULL UNIQUE,
    call_id    TEXT,
    name       TEXT NOT NULL,
    phone      TEXT NOT NULL,
    service    TEXT NOT NULL,
    start_utc  TEXT NOT NULL,
    end_utc    TEXT NOT NULL,
    notes      TEXT,
    status     TEXT NOT NULL DEFAULT 'booked',
    created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_slot ON appointments(start_utc) WHERE status = 'booked';
CREATE TABLE IF NOT EXISTS messages (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    call_id    TEXT,
    name       TEXT,
    phone      TEXT NOT NULL,
    body       TEXT NOT NULL,
    urgency    TEXT NOT NULL,
    status     TEXT NOT NULL DEFAULT 'new',
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS calls (
    call_id       TEXT PRIMARY KEY,
    provider      TEXT NOT NULL,
    from_number   TEXT,
    status        TEXT NOT NULL DEFAULT 'in_progress',
    duration_s    REAL,
    transcript    TEXT,
    summary       TEXT,
    analysis      TEXT,
    score         INTEGER,
    grade         TEXT,
    crm_contact_id TEXT,
    crm_status    TEXT NOT NULL DEFAULT 'pending',
    crm_steps     TEXT NOT NULL DEFAULT '[]',
    created_at    TEXT NOT NULL,
    ended_at      TEXT
);
CREATE TABLE IF NOT EXISTS call_events (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    call_id  TEXT NOT NULL,
    tool     TEXT NOT NULL,
    args     TEXT NOT NULL,
    result   TEXT NOT NULL,
    at       TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tool_results (
    idempotency_key TEXT PRIMARY KEY,
    result          TEXT NOT NULL,
    at              TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS crm_outbox (
    call_id    TEXT PRIMARY KEY,
    attempts   INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    updated_at TEXT NOT NULL
);
"""


class SlotTaken(Exception):
    pass


def utcnow() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def utc_text(dt: datetime) -> str:
    if dt.tzinfo is None:
        raise ValueError("datetime must be timezone-aware")
    return dt.astimezone(timezone.utc).isoformat(timespec="seconds")


class Database:
    def __init__(self, path: str = ":memory:"):
        self.conn = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self.conn.row_factory = sqlite3.Row
        self.lock = threading.RLock()
        with self.lock:
            self.conn.execute("PRAGMA journal_mode=WAL")
            self.conn.executescript(SCHEMA)

    def close(self) -> None:
        self.conn.close()

    def _one(self, sql: str, args: tuple = ()) -> dict[str, Any] | None:
        with self.lock:
            row = self.conn.execute(sql, args).fetchone()
        return dict(row) if row else None

    def _all(self, sql: str, args: tuple = ()) -> list[dict[str, Any]]:
        with self.lock:
            return [dict(r) for r in self.conn.execute(sql, args).fetchall()]

    def _exec(self, sql: str, args: tuple = ()) -> sqlite3.Cursor:
        with self.lock:
            return self.conn.execute(sql, args)

    # ---- appointments ------------------------------------------------------
    def booked_starts(self, start: datetime, end: datetime) -> set[str]:
        rows = self._all(
            "SELECT start_utc FROM appointments WHERE status='booked' AND start_utc>=? AND start_utc<?",
            (utc_text(start), utc_text(end)),
        )
        return {r["start_utc"] for r in rows}

    def insert_appointment(self, call_id: str | None, name: str, phone: str, service: str,
                           start: datetime, end: datetime, notes: str | None) -> dict[str, Any]:
        ref = "LA-" + secrets.token_hex(3).upper()
        try:
            cur = self._exec(
                """INSERT INTO appointments(ref, call_id, name, phone, service, start_utc, end_utc, notes, created_at)
                   VALUES (?,?,?,?,?,?,?,?,?)""",
                (ref, call_id, name, phone, service, utc_text(start), utc_text(end), notes, utcnow()),
            )
        except sqlite3.IntegrityError as exc:
            raise SlotTaken(str(exc)) from exc
        return self._one("SELECT * FROM appointments WHERE id=?", (cur.lastrowid,))  # type: ignore[return-value]

    # ---- messages ----------------------------------------------------------
    def insert_message(self, call_id: str | None, name: str | None, phone: str, body: str, urgency: str) -> dict[str, Any]:
        cur = self._exec(
            "INSERT INTO messages(call_id, name, phone, body, urgency, created_at) VALUES (?,?,?,?,?,?)",
            (call_id, name, phone, body, urgency, utcnow()),
        )
        return self._one("SELECT * FROM messages WHERE id=?", (cur.lastrowid,))  # type: ignore[return-value]

    def list_messages(self, status: str | None = "new") -> list[dict[str, Any]]:
        if status:
            return self._all("SELECT * FROM messages WHERE status=? ORDER BY id", (status,))
        return self._all("SELECT * FROM messages ORDER BY id")

    # ---- calls -------------------------------------------------------------
    def ensure_call(self, call_id: str, provider: str, from_number: str | None) -> None:
        self._exec(
            """INSERT INTO calls(call_id, provider, from_number, created_at) VALUES (?,?,?,?)
               ON CONFLICT(call_id) DO UPDATE SET from_number=COALESCE(calls.from_number, excluded.from_number)""",
            (call_id, provider, from_number, utcnow()),
        )

    def get_call(self, call_id: str) -> dict[str, Any] | None:
        row = self._one("SELECT * FROM calls WHERE call_id=?", (call_id,))
        if row:
            row["analysis"] = json.loads(row["analysis"]) if row.get("analysis") else None
            row["crm_steps"] = json.loads(row["crm_steps"])
        return row

    def list_calls(self, grade: str | None = None) -> list[dict[str, Any]]:
        sql = "SELECT call_id, from_number, status, score, grade, summary, crm_status, ended_at FROM calls"
        if grade:
            return self._all(sql + " WHERE grade=? ORDER BY created_at DESC", (grade,))
        return self._all(sql + " ORDER BY created_at DESC")

    def complete_call(self, call_id: str, duration_s: float | None, transcript: str, summary: str,
                      analysis: dict, score: int, grade: str) -> bool:
        """Mark the call finished. Returns False if it was already completed (duplicate webhook)."""
        cur = self._exec(
            """UPDATE calls SET status='completed', duration_s=?, transcript=?, summary=?, analysis=?,
               score=?, grade=?, ended_at=? WHERE call_id=? AND status!='completed'""",
            (duration_s, transcript, summary, json.dumps(analysis), score, grade, utcnow(), call_id),
        )
        return cur.rowcount == 1

    def set_crm_status(self, call_id: str, status: str, contact_id: str | None = None) -> None:
        self._exec(
            "UPDATE calls SET crm_status=?, crm_contact_id=COALESCE(?, crm_contact_id) WHERE call_id=?",
            (status, contact_id, call_id),
        )

    def crm_steps(self, call_id: str) -> list[str]:
        row = self._one("SELECT crm_steps FROM calls WHERE call_id=?", (call_id,))
        return json.loads(row["crm_steps"]) if row else []

    def mark_crm_step(self, call_id: str, step: str) -> None:
        steps = self.crm_steps(call_id)
        if step not in steps:
            steps.append(step)
            self._exec("UPDATE calls SET crm_steps=? WHERE call_id=?", (json.dumps(steps), call_id))

    def add_event(self, call_id: str, tool: str, args: dict, result: dict) -> None:
        self._exec(
            "INSERT INTO call_events(call_id, tool, args, result, at) VALUES (?,?,?,?,?)",
            (call_id, tool, json.dumps(args), json.dumps(result), utcnow()),
        )

    def events(self, call_id: str) -> list[dict[str, Any]]:
        rows = self._all("SELECT tool, args, result, at FROM call_events WHERE call_id=? ORDER BY id", (call_id,))
        return [{**r, "args": json.loads(r["args"]), "result": json.loads(r["result"])} for r in rows]

    # ---- idempotent tool calls --------------------------------------------
    def get_tool_result(self, key: str) -> dict | None:
        row = self._one("SELECT result FROM tool_results WHERE idempotency_key=?", (key,))
        return json.loads(row["result"]) if row else None

    def save_tool_result(self, key: str, result: dict) -> None:
        self._exec(
            "INSERT OR IGNORE INTO tool_results(idempotency_key, result, at) VALUES (?,?,?)",
            (key, json.dumps(result), utcnow()),
        )

    # ---- CRM outbox --------------------------------------------------------
    def outbox_add(self, call_id: str, error: str) -> None:
        self._exec(
            """INSERT INTO crm_outbox(call_id, attempts, last_error, updated_at) VALUES (?,1,?,?)
               ON CONFLICT(call_id) DO UPDATE SET attempts=crm_outbox.attempts+1, last_error=excluded.last_error,
               updated_at=excluded.updated_at""",
            (call_id, error[:500], utcnow()),
        )

    def outbox_remove(self, call_id: str) -> None:
        self._exec("DELETE FROM crm_outbox WHERE call_id=?", (call_id,))

    def outbox(self) -> list[dict[str, Any]]:
        return self._all("SELECT * FROM crm_outbox ORDER BY updated_at")
