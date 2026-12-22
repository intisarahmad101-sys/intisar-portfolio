"""End-of-call processing: analyse, score, summarise and write the outcome to the CRM.

CRM writes are split into steps (contact, tags, note, opportunity). Each step is retried with
backoff and recorded once done, so a failure part-way through never duplicates a note or an
opportunity: the outbox replay resumes at the step that failed.
"""

from __future__ import annotations

import time
from dataclasses import asdict
from typing import Callable

from .analysis import RuleBasedSummarizer, Summarizer, analyse, score_lead
from .config import Business
from .crm import Contact, CRMAdapter
from .db import Database
from .logs import log, mask
from .retry import PermanentError, TransientError, retry_call
from .tools import normalize_phone


class CallProcessor:
    def __init__(
        self,
        db: Database,
        business: Business,
        crm: CRMAdapter,
        summarizer: Summarizer | None = None,
        *,
        booked_stage: str = "booked",
        hot_stage: str = "hot-lead",
        attempts: int = 4,
        base_delay: float = 0.5,
        sleep: Callable[[float], None] = time.sleep,
        country_code: str = "1",
    ):
        self.db = db
        self.biz = business
        self.crm = crm
        self.summarizer = summarizer or RuleBasedSummarizer()
        self.booked_stage = booked_stage
        self.hot_stage = hot_stage
        self.attempts = attempts
        self.base_delay = base_delay
        self.sleep = sleep
        self.country_code = country_code

    def finish_call(
        self,
        call_id: str,
        provider: str,
        from_number: str | None,
        transcript: str,
        duration_s: float | None,
    ) -> dict:
        self.db.ensure_call(call_id, provider, normalize_phone(from_number, self.country_code))
        existing = self.db.get_call(call_id)
        if existing and existing["status"] == "completed":
            return {"call_id": call_id, "duplicate": True, "grade": existing["grade"], "score": existing["score"]}

        events = self.db.events(call_id)
        analysis = analyse(self.biz, transcript, events)
        phone = self._phone(call_id)
        lead = score_lead(analysis, transcript, duration_s, has_phone=bool(phone))
        summary = self.summarizer.summarize(transcript, analysis, lead)
        details = {**asdict(analysis), "score_reasons": lead.reasons}
        if not self.db.complete_call(call_id, duration_s, transcript, summary, details, lead.score, lead.grade):
            return {"call_id": call_id, "duplicate": True, "grade": lead.grade, "score": lead.score}
        log.info("call_completed", extra={"call_id": call_id, "outcome": analysis.outcome,
                                          "score": lead.score, "grade": lead.grade})
        synced = self.sync(call_id)
        return {"call_id": call_id, "duplicate": False, "outcome": analysis.outcome, "score": lead.score,
                "grade": lead.grade, "summary": summary, "crm_synced": synced}

    def _phone(self, call_id: str) -> str | None:
        call = self.db.get_call(call_id) or {}
        for ev in self.db.events(call_id):
            phone = normalize_phone(ev["args"].get("phone"), self.country_code)
            if phone:
                return phone
        return call.get("from_number")

    def sync(self, call_id: str) -> bool:
        call = self.db.get_call(call_id)
        if call is None or call["status"] != "completed":
            return False
        phone = self._phone(call_id)
        if not phone:
            self.db.set_crm_status(call_id, "skipped")
            log.info("crm_skipped_no_phone", extra={"call_id": call_id})
            return True
        try:
            self._push(call, phone)
        except (TransientError, PermanentError) as exc:
            self.db.set_crm_status(call_id, "failed")
            self.db.outbox_add(call_id, f"{type(exc).__name__}: {exc}")
            log.error("crm_sync_failed", extra={"call_id": call_id, "error": str(exc)})
            return False
        self.db.set_crm_status(call_id, "synced")
        self.db.outbox_remove(call_id)
        return True

    def _step(self, call_id: str, name: str, fn: Callable[[], object]) -> object:
        result = retry_call(fn, attempts=self.attempts, base_delay=self.base_delay, sleep=self.sleep)
        self.db.mark_crm_step(call_id, name)
        return result

    def _push(self, call: dict, phone: str) -> None:
        call_id, a = call["call_id"], call["analysis"]
        done = set(call["crm_steps"])
        contact_id = call.get("crm_contact_id")
        if "contact" not in done or not contact_id:
            contact_id = str(self._step(call_id, "contact",
                                        lambda: self.crm.upsert_contact(Contact(phone=phone, name=a["caller_name"]))))
            self.db.set_crm_status(call_id, "in_progress", contact_id)
            log.info("crm_contact_upserted", extra={"call_id": call_id, "phone": mask(phone)})
        if "tags" not in done:
            tags = ["ai-receptionist", f"lead-{call['grade']}", f"outcome-{a['outcome'].replace('_', '-')}"]
            if a.get("service"):
                tags.append("service-" + a["service"].lower().replace(" ", "-"))
            self._step(call_id, "tags", lambda: self.crm.add_tags(contact_id, tags))
        if "note" not in done:
            reasons = "\n".join(f"- {r}" for r in a.get("score_reasons", []))
            note = f"AI receptionist call {call_id}\n\n{call['summary']}\n\nLead score {call['score']} ({call['grade']}):\n{reasons}"
            self._step(call_id, "note", lambda: self.crm.add_note(contact_id, note))
        wants_opportunity = a["outcome"] == "booked" or call["grade"] == "hot"
        if wants_opportunity and "opportunity" not in done:
            stage = self.booked_stage if a["outcome"] == "booked" else self.hot_stage
            title = f"{a.get('service') or 'New enquiry'} - {a.get('caller_name') or phone}"
            self._step(call_id, "opportunity",
                       lambda: self.crm.create_opportunity(contact_id, title, a.get("estimated_value") or 0, stage))

    def retry_outbox(self) -> dict:
        results = {"synced": 0, "failed": 0}
        for entry in self.db.outbox():
            results["synced" if self.sync(entry["call_id"]) else "failed"] += 1
        return results
