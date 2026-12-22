"""FastAPI app: signed tool-call and call-event webhooks for voice AI platforms, plus an admin API."""

from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from typing import Any, Callable

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from pydantic import BaseModel, Field, ValidationError

from .analysis import OpenAICompatibleSummarizer, RuleBasedSummarizer, Summarizer
from .config import Business, Settings
from .crm import CRMAdapter, GoHighLevelCRM, InMemoryCRM
from .db import Database
from .logs import configure, log
from .scheduling import Scheduler
from .security import SignatureError, check_bearer, verify_signature
from .sync import CallProcessor
from .tools import CallContext, ToolExecutor


class CallEnd(BaseModel):
    from_number: str | None = None
    transcript: str = ""
    duration_seconds: float | None = Field(None, ge=0)


def _duration(started: Any, ended: Any) -> float | None:
    """Seconds between two ISO strings or two millisecond epochs."""
    try:
        if isinstance(started, (int, float)) and isinstance(ended, (int, float)):
            return max(0.0, (ended - started) / 1000)
        a = datetime.fromisoformat(str(started).replace("Z", "+00:00"))
        b = datetime.fromisoformat(str(ended).replace("Z", "+00:00"))
        return max(0.0, (b - a).total_seconds())
    except (TypeError, ValueError):
        return None


def build_crm(settings: Settings) -> CRMAdapter:
    if settings.crm_provider == "ghl":
        return GoHighLevelCRM(settings.ghl_token, settings.ghl_location_id, settings.ghl_pipeline_id)
    return InMemoryCRM()


def build_summarizer(settings: Settings) -> Summarizer:
    if settings.summarizer in ("openai", "llm"):
        return OpenAICompatibleSummarizer(settings.llm_base_url, settings.llm_api_key, settings.llm_model)
    return RuleBasedSummarizer()


def create_app(
    settings: Settings | None = None,
    *,
    crm: CRMAdapter | None = None,
    summarizer: Summarizer | None = None,
    now: Callable[[], datetime] | None = None,
    clock: Callable[[], float] = time.time,
    sleep: Callable[[float], None] = time.sleep,
) -> FastAPI:
    settings = settings or Settings.from_env()
    configure(settings.log_level)
    business = Business.load(settings.business_path)
    db = Database(settings.database_path)
    scheduler = Scheduler(db, business, now or (lambda: datetime.now(timezone.utc)))
    tools = ToolExecutor(db, business, scheduler, settings.default_country_code)
    crm = crm or build_crm(settings)
    processor = CallProcessor(
        db, business, crm, summarizer or build_summarizer(settings),
        booked_stage=settings.ghl_stage_booked_id or "booked",
        hot_stage=settings.ghl_stage_hot_id or "hot-lead",
        attempts=settings.crm_max_attempts,
        base_delay=settings.crm_base_delay_seconds,
        sleep=sleep,
        country_code=settings.default_country_code,
    )

    app = FastAPI(title="Voice Receptionist Webhooks", version="1.0.0")
    app.state.db, app.state.crm, app.state.processor = db, crm, processor

    async def signed_json(request: Request) -> dict:
        body = await request.body()
        try:
            verify_signature(
                settings.webhook_secret, body,
                request.headers.get("x-signature"), request.headers.get("x-signature-timestamp"),
                settings.signature_tolerance_seconds, now=clock(),
            )
        except SignatureError as exc:
            log.warning("webhook_rejected", extra={"path": request.url.path, "reason": str(exc)})
            raise HTTPException(status_code=401, detail=str(exc))
        try:
            data = json.loads(body or b"{}")
        except ValueError:
            raise HTTPException(status_code=400, detail="body is not JSON")
        if not isinstance(data, dict):
            raise HTTPException(status_code=400, detail="body must be a JSON object")
        return data

    def require_admin(authorization: str | None = Header(default=None)) -> None:
        if not check_bearer(settings.admin_token, authorization):
            raise HTTPException(status_code=401, detail="invalid or missing admin token")

    @app.get("/healthz")
    def healthz() -> dict:
        return {"status": "ok", "business": business.name, "crm": type(crm).__name__, "tools": tools.names}

    # ---- Vapi-style: one server URL for tool calls and end-of-call reports --
    @app.post("/webhooks/vapi")
    def vapi(data: dict = Depends(signed_json)) -> dict:
        message = data.get("message") or {}
        call = message.get("call") or {}
        call_id = call.get("id") or "unknown"
        caller = (call.get("customer") or {}).get("number")
        mtype = message.get("type")
        if mtype == "tool-calls":
            ctx = CallContext(call_id, "vapi", caller)
            results = []
            for tc in message.get("toolCallList") or []:
                fn = tc.get("function") or {}
                result = tools.execute(fn.get("name", ""), fn.get("arguments"), ctx, tool_call_id=tc.get("id"))
                results.append({"toolCallId": tc.get("id"), "result": json.dumps(result)})
            return {"results": results}
        if mtype == "end-of-call-report":
            artifact = message.get("artifact") or {}
            transcript = artifact.get("transcript") or message.get("transcript") or ""
            duration = message.get("durationSeconds")
            if duration is None:
                duration = _duration(message.get("startedAt"), message.get("endedAt"))
            return processor.finish_call(call_id, "vapi", caller, transcript, duration)
        return {"status": "ignored", "type": mtype}

    # ---- Retell-style: custom functions and call events ----------------------
    @app.post("/webhooks/retell/functions")
    def retell_function(data: dict = Depends(signed_json)) -> dict:
        call = data.get("call") or {}
        ctx = CallContext(call.get("call_id") or "unknown", "retell", call.get("from_number"))
        return tools.execute(data.get("name", ""), data.get("args"), ctx)

    @app.post("/webhooks/retell/events")
    def retell_event(data: dict = Depends(signed_json)) -> dict:
        event, call = data.get("event"), data.get("call") or {}
        if event not in ("call_ended", "call_analyzed") or not call.get("call_id"):
            return {"status": "ignored", "event": event}
        return processor.finish_call(
            call["call_id"], "retell", call.get("from_number"), call.get("transcript") or "",
            _duration(call.get("start_timestamp"), call.get("end_timestamp")),
        )

    # ---- Generic: any platform that can POST JSON (Bland, Synthflow, n8n...) -
    @app.post("/tools/{name}")
    def generic_tool(name: str, data: dict = Depends(signed_json), x_call_id: str = Header(...),
                     x_caller_number: str | None = Header(None), x_tool_call_id: str | None = Header(None)) -> dict:
        ctx = CallContext(x_call_id, "generic", x_caller_number)
        return tools.execute(name, data, ctx, tool_call_id=x_tool_call_id)

    @app.post("/calls/{call_id}/end")
    def generic_end(call_id: str, data: dict = Depends(signed_json)) -> dict:
        try:
            body = CallEnd.model_validate(data)
        except ValidationError as exc:
            raise HTTPException(status_code=422, detail=exc.errors(include_url=False, include_context=False))
        return processor.finish_call(call_id, "generic", body.from_number, body.transcript, body.duration_seconds)

    # ---- admin -------------------------------------------------------------------
    @app.get("/admin/tools", dependencies=[Depends(require_admin)])
    def tool_schemas() -> list[dict]:
        return tools.schemas()

    @app.get("/admin/calls", dependencies=[Depends(require_admin)])
    def list_calls(grade: str | None = None) -> list[dict]:
        return db.list_calls(grade)

    @app.get("/admin/calls/{call_id}", dependencies=[Depends(require_admin)])
    def get_call(call_id: str) -> dict:
        call = db.get_call(call_id)
        if call is None:
            raise HTTPException(status_code=404, detail="call not found")
        return {**call, "events": db.events(call_id)}

    @app.get("/admin/messages", dependencies=[Depends(require_admin)])
    def messages(status: str | None = "new") -> list[dict]:
        return db.list_messages(status or None)

    @app.get("/admin/outbox", dependencies=[Depends(require_admin)])
    def outbox() -> list[dict]:
        return db.outbox()

    @app.post("/admin/outbox/retry", dependencies=[Depends(require_admin)])
    def retry_outbox() -> dict:
        return processor.retry_outbox()

    return app


def get_app() -> FastAPI:  # pragma: no cover - uvicorn --factory entry point
    return create_app()
