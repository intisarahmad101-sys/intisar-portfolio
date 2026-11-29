"""Revenue-recovery sequences: follow up no-shows, quotes and lapsed customers until they reply or book."""
import json
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from .compliance import send_text
from .config import settings
from .db import Contact, Enrollment, as_utc, utcnow

# (delay before this step, message). Delay of step 0 is measured from enrolment.
SEQUENCES: dict[str, list[tuple[timedelta, str]]] = {
    "no_show": [
        (timedelta(minutes=30), "Hi {first}, it's {business}. Sorry we missed you today. Want to pick a new time? "
                                "Reply YES or book here: {link}"),
        (timedelta(days=1), "Hi {first}, still happy to get your {service} sorted. Reply YES and we'll call you."),
        (timedelta(days=3), "Last note from {business}: book any time at {link}. Reply STOP to opt out."),
    ],
    "quote_followup": [
        (timedelta(days=1), "Hi {first}, it's {business}. Any questions about your {service} quote? Reply here "
                            "and a person will answer."),
        (timedelta(days=3), "Hi {first}, we can hold your quoted price for {service} until Friday. "
                            "Reply YES to schedule."),
    ],
    "reactivation": [
        (timedelta(0), "Hi {first}, it's {business}. It's been about a year since your last {service}. "
                       "Want us to book your check-up? Reply YES or pick a time: {link}"),
        (timedelta(days=4), "Hi {first}, spring slots are filling up. Reply YES for a call back."),
        (timedelta(days=10), "Final reminder from {business}: {link}. Reply STOP to opt out."),
    ],
    "lead_followup": [
        (timedelta(hours=1), "Hi {first}, thanks for talking with us about {service}. "
                             "Here's the link to grab a time: {link}"),
        (timedelta(days=2), "Hi {first}, do you still need help with {service}? Reply YES and we'll call."),
    ],
}


def enroll(db: Session, contact: Contact, sequence: str, context: dict | None = None,
           now: datetime | None = None) -> Enrollment:
    if sequence not in SEQUENCES:
        raise ValueError(f"Unknown sequence '{sequence}'. Use one of: {', '.join(SEQUENCES)}.")
    now = now or utcnow()
    active = db.scalar(select(Enrollment).where(Enrollment.contact_id == contact.id,
                                                Enrollment.sequence == sequence, Enrollment.stopped.is_(None)))
    if active:
        return active  # never double-enrol the same person in the same sequence
    e = Enrollment(contact_id=contact.id, sequence=sequence, step=0, next_at=now + SEQUENCES[sequence][0][0],
                   context=json.dumps(context or {}))
    db.add(e)
    db.flush()
    return e


def stop_all(db: Session, contact: Contact, reason: str) -> int:
    rows = db.scalars(select(Enrollment).where(Enrollment.contact_id == contact.id,
                                               Enrollment.stopped.is_(None))).all()
    for e in rows:
        e.stopped, e.next_at = reason, None
    return len(rows)


def render(template: str, contact: Contact, ctx: dict) -> str:
    first = (contact.name or "there").split()[0]
    values = {"first": first, "business": settings.business_name, "link": settings.booking_link,
              "service": "service", **ctx}
    return template.format(**values)


def run_due(db: Session, now: datetime | None = None) -> int:
    now = now or utcnow()
    due = db.scalars(select(Enrollment).where(Enrollment.stopped.is_(None), Enrollment.next_at <= now)).all()
    sent = 0
    for e in due:
        contact = db.get(Contact, e.contact_id)
        if contact.opted_out:
            e.stopped, e.next_at = "opted_out", None
            continue
        steps = SEQUENCES[e.sequence]
        send_text(db, contact, f"sequence:{e.sequence}", render(steps[e.step][1], contact, json.loads(e.context)), now)
        sent += 1
        e.step += 1
        if e.step >= len(steps):
            e.stopped, e.next_at = "completed", None
        else:
            e.next_at = as_utc(e.next_at) + steps[e.step][0]
    db.commit()
    return sent
