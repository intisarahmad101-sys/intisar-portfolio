"""Conversation engine: FAQ answers, booking, rescheduling, cancelling and human handoff.

Short, state-dependent replies ("2", "yes", "10:30") are resolved deterministically before
any model is consulted. That keeps the booking path fast, cheap and predictable; the
language model is only asked to understand open-ended messages.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Callable

from .calendar import Calendar, InvalidSlot
from .knowledge import KnowledgeBase
from .llm import Interpretation, LLMProvider
from .logs import log, mask_phone
from .store import Appointment, Conversation, SlotTaken, Store
from .parsing import normalize, parse_choice, parse_date, parse_time, parse_yes_no

DEFAULT_SERVICE = "Check-up"
ABORT_WORDS = {"stop", "exit", "quit", "never mind", "nevermind", "forget it", "menu"}


@dataclass
class Reply:
    text: str | None
    handoff_id: int | None = None


class BookingAssistant:
    def __init__(
        self,
        store: Store,
        calendar: Calendar,
        kb: KnowledgeBase,
        llm: LLMProvider,
        now: Callable[[], datetime],
    ):
        self.store = store
        self.calendar = calendar
        self.kb = kb
        self.llm = llm
        self.now = now
        self.tz = calendar.tz

    # ---- formatting helpers -------------------------------------------------
    def _fmt(self, dt: datetime) -> str:
        local = dt.astimezone(self.tz)
        return local.strftime("%a %d %b, %I:%M %p").replace(" 0", " ")

    def _fmt_day(self, day: date) -> str:
        return day.strftime("%A %d %B").replace(" 0", " ")

    def _menu(self) -> str:
        return (
            "I can:\n"
            "• answer questions (hours, prices, insurance...)\n"
            "• *book* an appointment\n"
            "• *reschedule* or *cancel* your appointment\n"
            "• connect you with our team: type *human*"
        )

    # ---- entry point -------------------------------------------------------
    def handle(self, wa_id: str, name: str | None, text: str) -> Reply:
        conv = self.store.get_conversation(wa_id)
        if name:
            conv.name = name
        self.store.log_message(wa_id, "in", text)

        if conv.state == "handoff":
            # A person from the team owns this chat now; the bot stays quiet.
            self.store.save_conversation(conv)
            return Reply(None)

        reply = self._route(conv, text)
        self.store.save_conversation(conv)
        if reply.text:
            self.store.log_message(wa_id, "out", reply.text)
        return reply

    def _route(self, conv: Conversation, text: str) -> Reply:
        t = normalize(text)
        now = self.now()
        today = now.astimezone(self.tz).date()

        if t in ABORT_WORDS and conv.state != "idle":
            self._reset(conv)
            return Reply("No problem, I've stopped that. " + self._menu())

        if conv.state == "choosing_slot":
            handled = self._handle_slot_reply(conv, t, now, today)
            if handled:
                return handled
        elif conv.state == "confirm_cancel":
            decision = parse_yes_no(t)
            if decision is not None:
                return self._finish_cancel(conv, decision)

        interp = self.llm.interpret(text, today)
        log.info("intent", extra={"wa": mask_phone(conv.wa_id), "intent": interp.intent, "provider": self.llm.name})

        if interp.intent == "human":
            return self._handoff(conv, reason=text)
        if interp.intent in ("book", "reschedule", "cancel", "my_appointments"):
            self._reset(conv)
        if interp.intent == "thanks":
            return Reply("You're welcome! Anything else I can help with?")
        handler = {
            "greeting": self._greet,
            "book": self._start_booking,
            "reschedule": self._start_reschedule,
            "cancel": self._start_cancel,
            "my_appointments": self._list_appointments,
        }.get(interp.intent)
        return handler(conv, interp, now) if handler else self._faq(conv, text)

    def _reset(self, conv: Conversation) -> None:
        conv.state, conv.context = "idle", {}

    # ---- intents -----------------------------------------------------------
    def _greet(self, conv: Conversation, interp: Interpretation, now: datetime) -> Reply:
        hello = f"Hi {conv.name.split()[0]}!" if conv.name else "Hi!"
        return Reply(f"{hello} This is the {self.kb.business_name} assistant. {self._menu()}")

    def _faq(self, conv: Conversation, text: str) -> Reply:
        hits = self.kb.search(text, k=3)
        passages = [faq for score, faq in hits if score >= 1.0]
        answer = self.llm.answer(text, passages, self.kb.business_name) if passages else None
        if answer:
            return Reply(answer)
        return Reply("Sorry, I don't have an answer for that. " + self._menu())

    def _list_appointments(self, conv: Conversation, interp: Interpretation, now: datetime) -> Reply:
        upcoming = self.store.upcoming_for(conv.wa_id, now)
        if not upcoming:
            return Reply("You don't have any upcoming appointments. Type *book* to make one.")
        lines = [f"• {a.service}, {self._fmt(a.start)} (ref {a.ref})" for a in upcoming]
        return Reply("Your upcoming appointments:\n" + "\n".join(lines))

    def _start_booking(self, conv: Conversation, interp: Interpretation, now: datetime) -> Reply:
        service = interp.service or DEFAULT_SERVICE
        if interp.date and interp.time:
            start = datetime.combine(interp.date, interp.time, tzinfo=self.tz)
            try:
                appt = self.calendar.book(conv.wa_id, conv.name, service, start, now)
                return self._booked_reply(appt)
            except (InvalidSlot, SlotTaken) as exc:
                prefix = "That time is already taken. " if isinstance(exc, SlotTaken) else f"{exc} "
                return self._offer_slots(conv, "book", service, interp.date, now, prefix=prefix)
        return self._offer_slots(conv, "book", service, interp.date, now)

    def _start_reschedule(self, conv: Conversation, interp: Interpretation, now: datetime) -> Reply:
        upcoming = self.store.upcoming_for(conv.wa_id, now)
        if not upcoming:
            return Reply("I couldn't find an upcoming appointment for this number. Type *book* to make one.")
        appt = upcoming[0]
        if interp.date and interp.time:
            start = datetime.combine(interp.date, interp.time, tzinfo=self.tz)
            try:
                moved = self.calendar.reschedule(appt.id, start, now)
                return Reply(f"Done! Your {moved.service} is now on *{self._fmt(moved.start)}* (ref {moved.ref}).")
            except (InvalidSlot, SlotTaken):
                pass
        return self._offer_slots(
            conv, "reschedule", appt.service, interp.date, now,
            prefix=f"Your {appt.service} is on {self._fmt(appt.start)}. ", appointment_id=appt.id,
        )

    def _start_cancel(self, conv: Conversation, interp: Interpretation, now: datetime) -> Reply:
        upcoming = self.store.upcoming_for(conv.wa_id, now)
        if not upcoming:
            return Reply("You don't have an upcoming appointment to cancel.")
        appt = upcoming[0]
        conv.state, conv.context = "confirm_cancel", {"appointment_id": appt.id}
        return Reply(f"Cancel your {appt.service} on *{self._fmt(appt.start)}* (ref {appt.ref})? Reply *yes* or *no*.")

    def _finish_cancel(self, conv: Conversation, confirmed: bool) -> Reply:
        appt_id = conv.context.get("appointment_id")
        self._reset(conv)
        if not confirmed:
            return Reply("Okay, your appointment stays as it is.")
        appt = self.store.cancel(appt_id)
        return Reply(f"Your {appt.service} on {self._fmt(appt.start)} is cancelled. Type *book* any time to rebook.")

    def _handoff(self, conv: Conversation, reason: str) -> Reply:
        handoff = self.store.open_handoff(conv.wa_id, conv.name, reason[:500])
        conv.state, conv.context = "handoff", {"handoff_id": handoff.id}
        log.info("handoff_opened", extra={"wa": mask_phone(conv.wa_id), "handoff_id": handoff.id})
        return Reply(
            "I've passed your chat to our team. Someone will reply here shortly "
            "during opening hours.",
            handoff_id=handoff.id,
        )

    # ---- slot selection ----------------------------------------------------
    def _offer_slots(
        self,
        conv: Conversation,
        mode: str,
        service: str,
        day: date | None,
        now: datetime,
        prefix: str = "",
        appointment_id: int | None = None,
    ) -> Reply:
        today = now.astimezone(self.tz).date()
        if day and day < today:
            day = None
        found_day, slots = (day, self.calendar.free_slots(day, now)[:6]) if day else (None, [])
        note = ""
        if day and not slots:
            note = f"We have nothing free on {self._fmt_day(day)}. "
            found_day, slots = self.calendar.next_available(now, from_day=day + timedelta(days=1), limit=6)
        elif not day:
            found_day, slots = self.calendar.next_available(now, limit=6)
        if not slots:
            self._reset(conv)
            return Reply(prefix + note + "I couldn't find a free slot in the next few weeks. Type *human* and our team will help.")
        conv.state = "choosing_slot"
        conv.context = {
            "mode": mode,
            "service": service,
            "options": [s.isoformat() for s in slots],
            "appointment_id": appointment_id,
        }
        options = "\n".join(f"{i}. {s.astimezone(self.tz).strftime('%I:%M %p').lstrip('0')}" for i, s in enumerate(slots, 1))
        verb = "move it there" if mode == "reschedule" else f"book your *{service}*"
        return Reply(
            f"{prefix}{note}Free times on *{self._fmt_day(found_day)}*:\n{options}\n\n"
            f"Reply with a number to {verb}, or name another day."
        )

    def _handle_slot_reply(self, conv: Conversation, t: str, now: datetime, today: date) -> Reply | None:
        options = [datetime.fromisoformat(s) for s in conv.context.get("options", [])]
        idx = parse_choice(t, len(options))
        if idx is None:
            wanted = parse_time(t)
            if wanted and parse_date(t, today) is None:
                idx = next((i for i, s in enumerate(options) if s.astimezone(self.tz).time() == wanted), None)
                if idx is None:
                    return Reply("That time isn't free. Pick one of the numbers above, or name another day.")
        if idx is not None:
            return self._finish_slot(conv, options[idx], now)
        new_day = parse_date(t, today)
        if new_day:
            ctx = conv.context
            return self._offer_slots(conv, ctx["mode"], ctx["service"], new_day, now, appointment_id=ctx.get("appointment_id"))
        return None  # not a slot reply: let the normal intent flow handle it

    def _finish_slot(self, conv: Conversation, start: datetime, now: datetime) -> Reply:
        ctx = dict(conv.context)
        try:
            if ctx["mode"] == "reschedule":
                appt = self.calendar.reschedule(ctx["appointment_id"], start, now)
                self._reset(conv)
                return Reply(f"Done! Your {appt.service} is now on *{self._fmt(appt.start)}* (ref {appt.ref}).")
            appt = self.calendar.book(conv.wa_id, conv.name, ctx["service"], start, now)
        except (SlotTaken, InvalidSlot):
            return self._offer_slots(
                conv, ctx["mode"], ctx["service"], start.astimezone(self.tz).date(), now,
                prefix="Sorry, that slot was just taken. ", appointment_id=ctx.get("appointment_id"),
            )
        self._reset(conv)
        return self._booked_reply(appt)

    def _booked_reply(self, appt: Appointment) -> Reply:
        return Reply(
            f"You're booked! *{appt.service}* on *{self._fmt(appt.start)}*.\n"
            f"Reference: {appt.ref}\n"
            "Reply *reschedule* or *cancel* if your plans change."
        )
