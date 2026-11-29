"""Outbound channels. In DRY_RUN mode nothing leaves the server; every action is still logged."""
import logging

import httpx

from .config import settings

log = logging.getLogger("frontdesk.providers")


class Twilio:
    def __init__(self, client: httpx.Client | None = None):
        self.client = client or httpx.Client(timeout=10)
        self.sent: list[dict] = []

    def send_sms(self, to: str, body: str) -> str:
        self.sent.append({"to": to, "body": body})
        if settings.dry_run:
            log.info("DRY RUN sms to=%s body=%r", to, body)
            return "dry-run"
        r = self.client.post(
            f"https://api.twilio.com/2010-04-01/Accounts/{settings.twilio_sid}/Messages.json",
            auth=(settings.twilio_sid, settings.twilio_token),
            data={"From": settings.twilio_number, "To": to, "Body": body},
        )
        r.raise_for_status()
        return r.json()["sid"]


class Retell:
    BASE = "https://api.retellai.com"

    def __init__(self, client: httpx.Client | None = None):
        self.client = client or httpx.Client(timeout=10)
        self.calls: list[dict] = []

    def create_phone_call(self, to: str, variables: dict[str, str], metadata: dict) -> str:
        payload = {
            "from_number": settings.retell_from_number,
            "to_number": to,
            "retell_llm_dynamic_variables": variables,   # string values only
            "metadata": metadata,
        }
        if settings.retell_agent_id:
            payload["override_agent_id"] = settings.retell_agent_id
        self.calls.append(payload)
        if settings.dry_run:
            log.info("DRY RUN outbound AI call %s", payload)
            return f"dry-run-{len(self.calls)}"
        r = self.client.post(f"{self.BASE}/v2/create-phone-call", json=payload,
                             headers={"Authorization": f"Bearer {settings.retell_api_key}"})
        r.raise_for_status()
        return r.json()["call_id"]


twilio = Twilio()
retell = Retell()
