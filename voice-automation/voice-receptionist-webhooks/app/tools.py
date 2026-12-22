"""Provider-agnostic tool implementations that the voice agent calls mid-conversation.

Every result is a JSON object with ``ok`` and a short, speakable ``message`` the agent can
read out as-is, plus structured fields for the agent's reasoning. Tool calls are idempotent:
voice platforms retry on timeouts, and a retried ``book_appointment`` must not book twice.
"""

from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass
from typing import Any, Callable, Literal

from pydantic import BaseModel, Field, ValidationError

from .config import Business
from .db import Database, SlotTaken
from .logs import log, mask
from .scheduling import InvalidSlot, Scheduler, spoken_day, spoken_time


@dataclass(frozen=True)
class CallContext:
    call_id: str
    provider: str
    from_number: str | None = None


def normalize_phone(raw: str | None, country_code: str = "1") -> str | None:
    if not raw:
        return None
    digits = re.sub(r"\D", "", raw)
    if raw.strip().startswith("+"):
        return "+" + digits if 8 <= len(digits) <= 15 else None
    if len(digits) == 10 and country_code == "1":
        return "+1" + digits
    if len(digits) == 11 and digits.startswith("1") and country_code == "1":
        return "+" + digits
    return "+" + digits if 8 <= len(digits) <= 15 else None


class CheckAvailabilityArgs(BaseModel):
    date: str | None = Field(None, description="YYYY-MM-DD, 'today', 'tomorrow' or a weekday name")
    service: str | None = None
    part_of_day: Literal["morning", "afternoon", "any"] = "any"


class BookAppointmentArgs(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    start: str = Field(description="ISO 8601 start time, e.g. 2026-12-22T10:00")
    phone: str | None = Field(None, description="Defaults to the caller ID")
    service: str | None = None
    notes: str | None = Field(None, max_length=1000)


class TakeMessageArgs(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    name: str | None = Field(None, max_length=120)
    phone: str | None = None
    urgency: Literal["low", "normal", "high"] = "normal"


class TransferArgs(BaseModel):
    department: str = "service_desk"
    reason: str | None = Field(None, max_length=500)


# Tools that change state are de-duplicated; read-only tools are simply re-run on retry.
SIDE_EFFECT_TOOLS = {"book_appointment", "take_message"}


def tool_idempotency_key(ctx: CallContext, name: str, args: dict, tool_call_id: str | None) -> str:
    if tool_call_id:
        return f"{ctx.provider}:{tool_call_id}"
    digest = hashlib.sha256(json.dumps(args, sort_keys=True, default=str).encode()).hexdigest()[:24]
    return f"{ctx.provider}:{ctx.call_id}:{name}:{digest}"


class ToolExecutor:
    def __init__(self, db: Database, business: Business, scheduler: Scheduler, country_code: str = "1"):
        self.db = db
        self.biz = business
        self.scheduler = scheduler
        self.country_code = country_code
        self._tools: dict[str, tuple[type[BaseModel], Callable[[Any, CallContext], dict]]] = {
            "check_availability": (CheckAvailabilityArgs, self.check_availability),
            "book_appointment": (BookAppointmentArgs, self.book_appointment),
            "take_message": (TakeMessageArgs, self.take_message),
            "transfer": (TransferArgs, self.transfer),
        }

    @property
    def names(self) -> list[str]:
        return list(self._tools)

    def schemas(self) -> list[dict]:
        """JSON-schema tool definitions to paste into the voice platform's assistant config."""
        return [
            {"type": "function", "function": {"name": n, "parameters": model.model_json_schema()}}
            for n, (model, _) in self._tools.items()
        ]

    def execute(self, name: str, raw_args: Any, ctx: CallContext, tool_call_id: str | None = None) -> dict:
        if isinstance(raw_args, str):
            try:
                raw_args = json.loads(raw_args or "{}")
            except ValueError:
                raw_args = {"_raw": raw_args}
        raw_args = raw_args or {}
        if name not in self._tools:
            return {"ok": False, "error": "unknown_tool", "message": "Sorry, I can't do that on this line."}

        key = tool_idempotency_key(ctx, name, raw_args, tool_call_id)
        cached = self.db.get_tool_result(key) if name in SIDE_EFFECT_TOOLS else None
        if cached is not None:
            log.info("tool_replayed", extra={"tool": name, "call_id": ctx.call_id})
            return cached

        model, handler = self._tools[name]
        try:
            args = model.model_validate(raw_args)
        except ValidationError as exc:
            fields = sorted({".".join(map(str, e["loc"])) for e in exc.errors()})
            return {
                "ok": False,
                "error": "invalid_arguments",
                "fields": fields,
                "message": "Sorry, I missed some details. Could you repeat that?",
            }
        self.db.ensure_call(ctx.call_id, ctx.provider, normalize_phone(ctx.from_number, self.country_code))
        result = handler(args, ctx)
        self.db.add_event(ctx.call_id, name, raw_args, result)
        if name in SIDE_EFFECT_TOOLS:
            self.db.save_tool_result(key, result)
        log.info("tool_executed", extra={"tool": name, "call_id": ctx.call_id, "ok": result.get("ok")})
        return result

    # ---- tools ---------------------------------------------------------------
    def check_availability(self, args: CheckAvailabilityArgs, ctx: CallContext) -> dict:
        today = self.scheduler.local_now().date()
        wanted = self.scheduler.parse_day(args.date) or today
        if wanted < today:
            wanted = today
        slots = self.scheduler.free_slots(wanted, args.part_of_day)
        day, note = wanted, ""
        if not slots:
            day, slots = self.scheduler.next_available(wanted, args.part_of_day)
            if day and day != wanted:
                note = f"We're fully booked or closed on {spoken_day(wanted)}. "
        if not slots or day is None:
            return {"ok": True, "date": None, "slots": [],
                    "message": "I don't see any openings in the next few weeks. I can take a message for the team."}
        top = slots[:3]
        spoken = ", ".join(spoken_time(s) for s in top[:-1]) + (" or " if len(top) > 1 else "") + spoken_time(top[-1])
        return {
            "ok": True,
            "date": day.isoformat(),
            "slots": [{"start": s.isoformat(), "spoken": spoken_time(s)} for s in slots[:6]],
            "message": f"{note}On {spoken_day(day)} I have {spoken}. Which works best?",
        }

    def book_appointment(self, args: BookAppointmentArgs, ctx: CallContext) -> dict:
        phone = normalize_phone(args.phone, self.country_code) or normalize_phone(ctx.from_number, self.country_code)
        if not phone:
            return {"ok": False, "error": "missing_phone", "message": "What's the best number to reach you?"}
        service = self.biz.service(args.service)
        service_name = service.name if service else (args.service or "General appointment")
        try:
            start = self.scheduler.parse_start(args.start)
            appt = self.scheduler.book(ctx.call_id, args.name.strip(), phone, service_name, start, args.notes)
        except InvalidSlot as exc:
            return {"ok": False, "error": "invalid_slot", "message": f"{exc} Shall I check other times?"}
        except SlotTaken:
            return {"ok": False, "error": "slot_taken", "message": "That time was just taken. Shall I check the next openings?"}
        local = start.astimezone(self.scheduler.tz)
        log.info("appointment_booked", extra={"ref": appt["ref"], "phone": mask(phone)})
        return {
            "ok": True,
            "reference": appt["ref"],
            "start": local.isoformat(),
            "service": service_name,
            "message": f"You're booked for {service_name} on {spoken_day(local.date())} at {spoken_time(local)}. "
                       f"We'll see you then, {args.name.split()[0]}.",
        }

    def take_message(self, args: TakeMessageArgs, ctx: CallContext) -> dict:
        phone = normalize_phone(args.phone, self.country_code) or normalize_phone(ctx.from_number, self.country_code)
        if not phone:
            return {"ok": False, "error": "missing_phone", "message": "What number should the team call you back on?"}
        msg = self.db.insert_message(ctx.call_id, args.name, phone, args.message.strip(), args.urgency)
        when = "as soon as possible" if args.urgency == "high" else "within one business day"
        return {"ok": True, "message_id": msg["id"],
                "message": f"Got it. I've passed your message to the team and they'll call you back {when}."}

    def transfer(self, args: TransferArgs, ctx: CallContext) -> dict:
        key = args.department.strip().lower().replace(" ", "_")
        dept = self.biz.departments.get(key) or self.biz.departments.get("service_desk")
        if dept is None:
            return {"ok": False, "action": "take_message", "error": "no_department",
                    "message": "I can't transfer you right now, but I can take a message."}
        team = dept.name.replace("_", " ")
        if dept.always_available or self.scheduler.is_open_now():
            return {"ok": True, "action": "transfer", "department": dept.name, "destination": dept.number,
                    "message": f"Connecting you to our {team} now."}
        opening = self.scheduler.next_opening()
        back = f" They're back {spoken_day(opening.date())} at {spoken_time(opening)}." if opening else ""
        return {"ok": True, "action": "take_message", "department": dept.name,
                "message": f"Our {team} is offline right now.{back} Can I take a message for them?"}
