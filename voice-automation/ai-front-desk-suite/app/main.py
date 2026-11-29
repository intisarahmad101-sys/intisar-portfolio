import json
import logging
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone
from statistics import median
from xml.sax.saxutils import escape

from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import compliance, providers, scheduling, sequences
from .compliance import START_WORDS, STOP_WORDS, TZ, flush_queue, send_text
from .config import settings
from .db import Base, Booking, Call, Contact, Lead, Message, Session as DBSession, as_utc, engine, utcnow
from .signatures import valid_retell, valid_twilio

log = logging.getLogger("frontdesk")


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(engine)
    yield


app = FastAPI(title="AI Front Desk", version="1.0.0", lifespan=lifespan)


def get_db():
    with DBSession() as db:
        yield db


def normalise(phone: str) -> str:
    digits = "".join(c for c in phone if c.isdigit())
    if len(digits) == 10:
        digits = "1" + digits
    if not 11 <= len(digits) <= 15:
        raise HTTPException(422, f"'{phone}' is not a valid phone number. Use E.164, e.g. +15125550123.")
    return "+" + digits


def upsert_contact(db: Session, phone: str, name: str = "") -> Contact:
    phone = normalise(phone)
    c = db.scalar(select(Contact).where(Contact.phone == phone))
    if not c:
        c = Contact(phone=phone, name=name)
        db.add(c)
        db.flush()
    elif name and not c.name:
        c.name = name
    return c


def twiml(inner: str = "") -> Response:
    return Response(f'<?xml version="1.0" encoding="UTF-8"?><Response>{inner}</Response>',
                    media_type="application/xml")


async def twilio_form(request: Request, x_twilio_signature: str | None = Header(None)) -> dict[str, str]:
    form = {k: str(v) for k, v in (await request.form()).items()}
    url = settings.public_base_url.rstrip("/") + request.url.path
    if settings.validate_twilio and not valid_twilio(settings.twilio_token, url, form, x_twilio_signature):
        raise HTTPException(403, "Invalid Twilio signature. Check PUBLIC_BASE_URL matches the webhook URL in Twilio.")
    return form


async def retell_body(request: Request, x_retell_signature: str | None = Header(None)) -> dict:
    raw = (await request.body()).decode()
    if not valid_retell(settings.retell_api_key, raw, x_retell_signature):
        raise HTTPException(401, "Invalid Retell signature.")
    return json.loads(raw)


def require_secret(x_webhook_secret: str | None = Header(None)) -> None:
    if x_webhook_secret != settings.lead_webhook_secret:
        raise HTTPException(401, "Missing or wrong X-Webhook-Secret header.")


@app.get("/health")
def health():
    return {"status": "ok", "dry_run": settings.dry_run}


# ---------------------------------------------------------------- missed-call text-back
@app.post("/twilio/voice/incoming")
def incoming_call(form: dict = Depends(twilio_form)):
    """Ring the business phone first; Twilio calls dial-result when that attempt ends."""
    action = f"{settings.public_base_url.rstrip('/')}/twilio/voice/dial-result"
    return twiml(f'<Dial timeout="18" action="{action}" method="POST">{escape(settings.business_phone)}</Dial>')


@app.post("/twilio/voice/dial-result")
def dial_result(form: dict = Depends(twilio_form), db: Session = Depends(get_db)):
    if form.get("DialCallStatus") not in {"no-answer", "busy", "failed", "canceled"}:
        return twiml("<Hangup/>")
    contact = upsert_contact(db, form["From"])
    if not db.scalar(select(Call).where(Call.provider_id == form["CallSid"])):
        db.add(Call(provider_id=form["CallSid"], contact_id=contact.id, kind="missed"))
    body = (f"Hi, it's {settings.business_name}. Sorry we missed your call! How can we help? "
            f"Reply here or book a visit: {settings.booking_link}")
    send_text(db, contact, "textback", body, dedupe=True)
    db.commit()
    say = f"Sorry we missed you. We've just sent you a text from {settings.business_name}. Talk soon."
    return twiml(f'<Say voice="Polly.Joanna">{escape(say)}</Say><Hangup/>')


@app.post("/twilio/sms/inbound")
def inbound_sms(form: dict = Depends(twilio_form), db: Session = Depends(get_db)):
    contact = upsert_contact(db, form["From"])
    text = form.get("Body", "").strip()
    word = text.lower()
    db.add(Message(contact_id=contact.id, direction="in", kind="reply", body=text, status="received"))
    if word in STOP_WORDS:
        contact.opted_out = True
        sequences.stop_all(db, contact, "opted_out")
        db.commit()
        return twiml()  # the carrier/Twilio sends the legally required STOP confirmation
    if word in START_WORDS and contact.opted_out:
        contact.opted_out = False
        db.commit()
        return twiml()
    sequences.stop_all(db, contact, "replied")  # a human conversation takes over from automation
    reply = ""
    if word in {"yes", "y", "book"}:
        reply = f"Great! Pick any time here: {settings.booking_link} or reply with a day and we'll confirm."
    db.commit()
    return twiml(f"<Message>{escape(reply)}</Message>" if reply else "")


# ---------------------------------------------------------------- speed to lead
class LeadIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    phone: str
    service: str = Field(default="AC repair", max_length=80)
    source: str = Field(default="website", max_length=40)


@app.post("/leads", status_code=201, dependencies=[Depends(require_secret)])
def new_lead(body: LeadIn, db: Session = Depends(get_db)):
    """Web form / Facebook lead / GoHighLevel workflow webhook. Text within seconds, then an AI call."""
    received = utcnow()
    contact = upsert_contact(db, body.phone, body.name)
    lead = Lead(contact_id=contact.id, source=body.source, service=body.service, received_at=received)
    db.add(lead)
    db.flush()
    first = body.name.split()[0]
    msg = send_text(db, contact, "speed_to_lead",
                    f"Hi {first}, it's {settings.business_name}. Got your request about {body.service}. "
                    f"Our assistant will call you in a minute to get you booked.")
    call_id = None
    if not contact.opted_out and not compliance.in_quiet_hours(received):
        call_id = providers.retell.create_phone_call(
            contact.phone,
            variables={"customer_name": first, "service": body.service, "business_name": settings.business_name},
            metadata={"lead_id": str(lead.id), "source": body.source},
        )
        db.add(Call(provider_id=call_id, contact_id=contact.id, kind="ai_outbound"))
    lead.call_id = call_id
    lead.first_touch_at = utcnow() if msg.status == "sent" or call_id else None
    lead.outcome = "contacted" if lead.first_touch_at else "new"
    db.commit()
    seconds = (lead.first_touch_at - received).total_seconds() if lead.first_touch_at else None
    return {"lead_id": lead.id, "text": msg.status, "call_id": call_id, "response_seconds": seconds}


# ---------------------------------------------------------------- AI receptionist tools (Retell custom functions)
def _windows(db: Session, args: dict) -> list[datetime]:
    today = datetime.now(TZ).date()
    raw = str(args.get("day", "")).strip().lower()
    if raw in ("", "soonest", "asap"):
        days = [today + timedelta(days=i) for i in range(0, 6)]
    elif raw == "today":
        days = [today]
    elif raw == "tomorrow":
        days = [today + timedelta(days=1)]
    else:
        try:
            days = [date.fromisoformat(raw)]
        except ValueError:
            return []
    out = []
    for d in days:
        out += scheduling.free_windows(db, d, datetime.now(TZ))
    return out[:3]


@app.post("/retell/functions")
def retell_function(payload: dict = Depends(retell_body), db: Session = Depends(get_db)):
    name, args, call = payload.get("name"), payload.get("args") or {}, payload.get("call") or {}
    caller = call.get("from_number") if call.get("direction", "inbound") == "inbound" else call.get("to_number")

    if name == "check_availability":
        wins = _windows(db, args)
        if not wins:
            return {"result": "No arrival windows open for that day. Offer the soonest available instead."}
        return {"windows": [{"window_id": w.isoformat(), "spoken": scheduling.speakable(w)} for w in wins]}

    if name == "book_appointment":
        try:
            start = datetime.fromisoformat(args["window_id"])
        except (KeyError, ValueError):
            return {"result": "I need a window_id from check_availability before booking."}
        contact = upsert_contact(db, args.get("phone") or caller or "", args.get("name", ""))
        if start not in scheduling.free_windows(db, start.astimezone(TZ).date(), datetime.now(TZ)):
            return {"result": "That window was just taken. Call check_availability again and offer the next one."}
        db.add(Booking(contact_id=contact.id, start_at=start.astimezone(timezone.utc), service=args.get("service", "service visit"),
                       address=args.get("address", ""), source="ai_call"))
        try:
            db.flush()
        except IntegrityError:
            db.rollback()
            return {"result": "That window was just taken. Offer another one."}
        if c := db.scalar(select(Call).where(Call.provider_id == call.get("call_id"))):
            c.booked = True
        lead_id = (call.get("metadata") or {}).get("lead_id")
        if lead_id and (lead := db.get(Lead, int(lead_id))):
            lead.outcome = "booked"
        sequences.stop_all(db, contact, "booked")
        send_text(db, contact, "confirmation", f"You're booked with {settings.business_name}: "
                  f"{scheduling.speakable(start)}. Reply here if anything changes.")
        db.commit()
        return {"result": f"Booked for {scheduling.speakable(start)}. A confirmation text is on its way."}

    if name == "take_message":
        contact = upsert_contact(db, args.get("callback_number") or caller or "", args.get("name", ""))
        note = f"Message for {settings.business_name}: {args.get('name', 'Caller')} ({contact.phone}) - " \
               f"{args.get('reason', 'no reason given')}"
        providers.twilio.send_sms(settings.business_phone, note)
        db.commit()
        return {"result": "Message passed to the team. Tell the caller someone will call back within the hour."}

    return {"result": f"Unknown function '{name}'."}


@app.post("/retell/webhook", status_code=204)
def retell_webhook(payload: dict = Depends(retell_body), db: Session = Depends(get_db)):
    if payload.get("event") != "call_analyzed":
        return Response(status_code=204)
    call = payload["call"]
    rec = db.scalar(select(Call).where(Call.provider_id == call["call_id"]))
    if not rec:
        number = call.get("from_number") if call.get("direction") == "inbound" else call.get("to_number")
        contact = upsert_contact(db, number) if number else None
        rec = Call(provider_id=call["call_id"], contact_id=contact.id if contact else None,
                   kind="ai_inbound" if call.get("direction") == "inbound" else "ai_outbound")
        db.add(rec)
    rec.summary = (call.get("call_analysis") or {}).get("call_summary", "")
    lead_id = (call.get("metadata") or {}).get("lead_id")
    if lead_id and not rec.booked and rec.contact_id:
        lead = db.get(Lead, int(lead_id))
        if lead and lead.outcome != "booked":
            sequences.enroll(db, db.get(Contact, rec.contact_id), "lead_followup", {"service": lead.service})
    db.commit()
    return Response(status_code=204)


# ---------------------------------------------------------------- revenue recovery
class EnrollIn(BaseModel):
    phone: str
    name: str = ""
    sequence: str
    context: dict[str, str] = {}


@app.post("/recovery/enroll", status_code=201, dependencies=[Depends(require_secret)])
def recovery_enroll(body: EnrollIn, db: Session = Depends(get_db)):
    contact = upsert_contact(db, body.phone, body.name)
    if contact.opted_out:
        raise HTTPException(409, f"{contact.phone} opted out of texts and can't be enrolled.")
    try:
        e = sequences.enroll(db, contact, body.sequence, body.context)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    db.commit()
    return {"enrollment_id": e.id, "next_at": as_utc(e.next_at)}


@app.post("/jobs/tick", dependencies=[Depends(require_secret)])
def tick(db: Session = Depends(get_db)):
    """Call every few minutes (cron, n8n schedule trigger, Azure Logic App)."""
    return {"queued_sent": flush_queue(db), "sequence_messages": sequences.run_due(db)}


# ---------------------------------------------------------------- AI operations dashboard data
@app.get("/ops/metrics", dependencies=[Depends(require_secret)])
def metrics(days: int = 30, db: Session = Depends(get_db)):
    since = utcnow() - timedelta(days=days)

    def count(q):
        return db.scalar(select(func.count()).select_from(q.subquery())) or 0

    missed = db.scalars(select(Call).where(Call.kind == "missed", Call.created_at >= since)).all()
    missed_contacts = {c.contact_id for c in missed}
    bookings = db.scalars(select(Booking).where(Booking.created_at >= since)).all()
    recovered = {b.contact_id for b in bookings} & missed_contacts
    leads = db.scalars(select(Lead).where(Lead.received_at >= since)).all()
    response = [(as_utc(l.first_touch_at) - as_utc(l.received_at)).total_seconds() for l in leads if l.first_touch_at]
    return {
        "period_days": days,
        "missed_calls": len(missed),
        "missed_callers_who_booked": len(recovered),
        "textbacks_sent": count(select(Message.id).where(Message.kind == "textback", Message.status == "sent",
                                                         Message.created_at >= since)),
        "leads": len(leads),
        "leads_booked": sum(1 for l in leads if l.outcome == "booked"),
        "median_lead_response_seconds": round(median(response), 1) if response else None,
        "ai_bookings": sum(1 for b in bookings if b.source == "ai_call"),
        "opt_outs": count(select(Contact.id).where(Contact.opted_out.is_(True))),
        "estimated_recovered_revenue": len(recovered) * settings.avg_job_value,
        "estimate_basis": f"missed callers who later booked x average job value ({settings.avg_job_value})",
    }
