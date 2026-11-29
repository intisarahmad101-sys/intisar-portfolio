"""Glue between the AI front desk and GoHighLevel.

* `lead_from_workflow`  - normalise the payload of a GHL Workflow "Webhook" action into a lead.
* `record_call_outcome` - after an AI call: upsert the contact, tag it, note the call summary and
                          put a booked job into the pipeline.
"""
from __future__ import annotations

from dataclasses import dataclass

from .client import GHLClient


@dataclass
class Lead:
    name: str
    phone: str
    email: str
    service: str
    source: str
    contact_id: str | None


def lead_from_workflow(payload: dict) -> Lead:
    """GHL workflow webhooks send standard contact fields at the top level, plus `customData`."""
    custom = payload.get("customData") or {}
    name = payload.get("full_name") or " ".join(
        p for p in (payload.get("first_name"), payload.get("last_name")) if p) or "there"
    phone = payload.get("phone") or custom.get("phone") or ""
    if not phone:
        raise ValueError("Workflow payload has no phone number; add {{contact.phone}} to the webhook data.")
    return Lead(name=name, phone=phone, email=payload.get("email", ""),
                service=custom.get("service") or payload.get("service") or "service enquiry",
                source=custom.get("source") or payload.get("contact_source") or "gohighlevel",
                contact_id=payload.get("contact_id"))


def record_call_outcome(ghl: GHLClient, *, phone: str, name: str, summary: str, booked: bool,
                        pipeline_id: str, booked_stage_id: str, job_value: float, service: str) -> dict:
    first, _, last = name.partition(" ")
    contact = ghl.upsert_contact(phone=phone, first_name=first, last_name=last, source="AI receptionist")["contact"]
    cid = contact["id"]
    ghl.add_tags(cid, ["ai-call", "booked" if booked else "needs-follow-up"])
    ghl.add_note(cid, f"AI call summary: {summary}" if summary else "AI call (no summary)")
    result = {"contact_id": cid, "opportunity_id": None}
    if booked:
        opp = ghl.create_opportunity(contact_id=cid, pipeline_id=pipeline_id, stage_id=booked_stage_id,
                                     name=f"{name} - {service}", value=job_value)
        result["opportunity_id"] = opp["opportunity"]["id"]
    return result
