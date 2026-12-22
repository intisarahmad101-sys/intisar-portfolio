"""FastAPI application: WhatsApp webhook plus a small staff/admin API."""

from __future__ import annotations

import json
import time
from datetime import date, datetime, timedelta
from typing import Callable

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field

from .calendar import Calendar
from .config import Settings
from .dialog import BookingAssistant
from .knowledge import KnowledgeBase
from .llm import LLMProvider, build_provider
from .logs import configure, log, mask_phone
from .ratelimit import TokenBucket
from .security import check_bearer, verify_meta_signature
from .store import Store
from .whatsapp import CloudAPISender, DryRunSender, Sender, SendError, parse_webhook

UNSUPPORTED_REPLY = "Sorry, I can only read text messages. Please type your question, or *human* to reach our team."


class StaffReply(BaseModel):
    text: str = Field(min_length=1, max_length=4096)


def create_app(
    settings: Settings | None = None,
    *,
    sender: Sender | None = None,
    llm: LLMProvider | None = None,
    now: Callable[[], datetime] | None = None,
    clock: Callable[[], float] = time.monotonic,
) -> FastAPI:
    settings = settings or Settings.from_env()
    configure(settings.log_level)

    kb = KnowledgeBase.load(settings.knowledge_base_path)
    store = Store(settings.database_path)
    calendar = Calendar(
        store,
        tz=settings.timezone,
        open_hour=settings.open_hour,
        close_hour=settings.close_hour,
        slot_minutes=settings.slot_minutes,
        open_weekdays=settings.open_weekdays,
        closed_dates=kb.closed_dates,
        horizon_days=settings.booking_horizon_days,
    )
    llm = llm or build_provider(
        settings.llm_provider,
        kb,
        **(
            {}
            if settings.llm_provider in ("", "rules", "none", "offline")
            else {
                "base_url": settings.llm_base_url,
                "api_key": settings.llm_api_key,
                "model": settings.llm_model,
                "timeout": settings.llm_timeout_seconds,
            }
        ),
    )
    if sender is None:
        sender = (
            DryRunSender()
            if settings.dry_run
            else CloudAPISender(settings.access_token, settings.phone_number_id, settings.graph_api_version)
        )
    now = now or (lambda: datetime.now(calendar.tz))
    assistant = BookingAssistant(store, calendar, kb, llm, now)
    limiter = TokenBucket(settings.rate_limit_capacity, settings.rate_limit_refill_seconds, clock)

    app = FastAPI(title="WhatsApp AI Booking Bot", version="1.0.0")
    app.state.store, app.state.sender, app.state.assistant = store, sender, assistant

    def deliver(wa_id: str, text: str) -> bool:
        try:
            sender.send_text(wa_id, text)
            return True
        except SendError:
            return False

    def require_admin(authorization: str | None = Header(default=None)) -> None:
        if not check_bearer(settings.admin_token, authorization):
            raise HTTPException(status_code=401, detail="invalid or missing admin token")

    @app.get("/healthz")
    def healthz() -> dict:
        return {"status": "ok", "llm": llm.name, "dry_run": settings.dry_run}

    @app.get("/webhook", response_class=PlainTextResponse)
    def verify_subscription(
        mode: str = Query("", alias="hub.mode"),
        token: str = Query("", alias="hub.verify_token"),
        challenge: str = Query("", alias="hub.challenge"),
    ) -> str:
        if mode == "subscribe" and settings.verify_token and token == settings.verify_token:
            return challenge
        raise HTTPException(status_code=403, detail="verification failed")

    @app.post("/webhook")
    async def receive(request: Request) -> dict:
        body = await request.body()
        if not verify_meta_signature(settings.app_secret, body, request.headers.get("x-hub-signature-256")):
            log.warning("webhook_bad_signature")
            raise HTTPException(status_code=401, detail="invalid signature")
        try:
            payload = json.loads(body)
        except ValueError:
            raise HTTPException(status_code=400, detail="body is not JSON")

        stats = {"processed": 0, "duplicates": 0, "rate_limited": 0, "replied": 0}
        for msg in parse_webhook(payload):
            if not store.mark_processed(msg.message_id, msg.wa_id):
                stats["duplicates"] += 1
                log.info("duplicate_message", extra={"message_id": msg.message_id})
                continue
            if not limiter.allow(msg.wa_id):
                stats["rate_limited"] += 1
                log.warning("rate_limited", extra={"wa": mask_phone(msg.wa_id)})
                continue
            stats["processed"] += 1
            started = time.perf_counter()
            if not msg.text:
                reply_text = UNSUPPORTED_REPLY
            else:
                reply = assistant.handle(msg.wa_id, msg.name, msg.text)
                reply_text = reply.text
            if reply_text and deliver(msg.wa_id, reply_text):
                stats["replied"] += 1
            log.info(
                "message_handled",
                extra={
                    "wa": mask_phone(msg.wa_id),
                    "type": msg.type,
                    "replied": bool(reply_text),
                    "ms": round((time.perf_counter() - started) * 1000, 1),
                },
            )
        # Always 200 for a correctly signed request, so Meta doesn't retry what we've handled.
        return {"status": "ok", **stats}

    # ---- staff API ---------------------------------------------------------
    @app.get("/admin/handoffs", dependencies=[Depends(require_admin)])
    def list_handoffs(status: str | None = "open") -> list[dict]:
        return [
            {**h.__dict__, "transcript": store.transcript(h.wa_id, limit=10)}
            for h in store.list_handoffs(status or None)
        ]

    @app.post("/admin/handoffs/{handoff_id}/reply", dependencies=[Depends(require_admin)])
    def staff_reply(handoff_id: int, body: StaffReply) -> dict:
        try:
            handoff = store.get_handoff(handoff_id)
        except KeyError:
            raise HTTPException(status_code=404, detail="handoff not found")
        if handoff.status != "open":
            raise HTTPException(status_code=409, detail="handoff already resolved")
        store.log_message(handoff.wa_id, "staff", body.text)
        if not deliver(handoff.wa_id, body.text):
            raise HTTPException(status_code=502, detail="WhatsApp send failed")
        return {"status": "sent"}

    @app.post("/admin/handoffs/{handoff_id}/resolve", dependencies=[Depends(require_admin)])
    def resolve(handoff_id: int) -> dict:
        try:
            handoff = store.resolve_handoff(handoff_id)
        except KeyError:
            raise HTTPException(status_code=404, detail="handoff not found")
        deliver(handoff.wa_id, "Thanks for chatting with our team. The assistant is back if you need anything else.")
        return {"status": handoff.status, "id": handoff.id}

    @app.get("/admin/appointments", dependencies=[Depends(require_admin)])
    def appointments(day: date | None = None) -> list[dict]:
        day = day or now().astimezone(calendar.tz).date()
        start = datetime.combine(day, datetime.min.time(), tzinfo=calendar.tz)
        return [
            {
                "ref": a.ref,
                "service": a.service,
                "name": a.name,
                "wa": mask_phone(a.wa_id),
                "start": a.start.astimezone(calendar.tz).isoformat(),
            }
            for a in store.booked_between(start, start + timedelta(days=1))
        ]

    return app


def get_app() -> FastAPI:  # pragma: no cover - entry point for uvicorn --factory
    return create_app()
