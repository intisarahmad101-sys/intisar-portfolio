"""Rules every outbound text and call passes through: opt-outs, quiet hours, de-duplication."""
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .db import Contact, Message, as_utc, utcnow

TZ = ZoneInfo(settings.timezone)
STOP_WORDS = {"stop", "stopall", "unsubscribe", "cancel", "end", "quit"}
START_WORDS = {"start", "unstop", "yes"}


def in_quiet_hours(now: datetime) -> bool:
    local = now.astimezone(TZ).time()
    return local >= time(settings.quiet_start) or local < time(settings.quiet_end)


def next_allowed(now: datetime) -> datetime:
    """Next moment outside quiet hours (08:00 local today or tomorrow)."""
    local = now.astimezone(TZ)
    candidate = local.replace(hour=settings.quiet_end, minute=0, second=0, microsecond=0)
    if candidate <= local:
        candidate += timedelta(days=1)
    return candidate.astimezone(ZoneInfo("UTC"))


def recently_texted(db: Session, contact: Contact, kind: str, now: datetime) -> bool:
    since = now - timedelta(hours=settings.dedupe_hours)
    last = db.scalar(select(Message.created_at).where(
        Message.contact_id == contact.id, Message.kind == kind, Message.direction == "out",
        Message.status.in_(["sent", "queued"])).order_by(Message.created_at.desc()).limit(1))
    return last is not None and as_utc(last) >= since


def send_text(db: Session, contact: Contact, kind: str, body: str, now: datetime | None = None,
              dedupe: bool = False) -> Message:
    from .providers import twilio  # late import so tests can swap the provider

    now = now or utcnow()
    msg = Message(contact_id=contact.id, direction="out", kind=kind, body=body, created_at=now)
    if contact.opted_out:
        msg.status = "blocked"
    elif dedupe and recently_texted(db, contact, kind, now):
        msg.status = "blocked"
    elif in_quiet_hours(now):
        msg.status, msg.scheduled_for = "queued", next_allowed(now)
    else:
        twilio.send_sms(contact.phone, body)
        msg.status = "sent"
    db.add(msg)
    db.flush()
    return msg


def flush_queue(db: Session, now: datetime | None = None) -> int:
    from .providers import twilio

    now = now or utcnow()
    due = db.scalars(select(Message).where(Message.status == "queued", Message.scheduled_for <= now)).all()
    for m in due:
        contact = db.get(Contact, m.contact_id)
        if contact.opted_out:
            m.status = "blocked"
            continue
        twilio.send_sms(contact.phone, m.body)
        m.status = "sent"
    db.commit()
    return len(due)
