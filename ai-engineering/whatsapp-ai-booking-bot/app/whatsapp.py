"""WhatsApp Cloud API: webhook payload parsing and outbound messages."""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Any, Callable, Protocol

import httpx

from .logs import log, mask_phone


@dataclass(frozen=True)
class InboundMessage:
    message_id: str
    wa_id: str
    name: str | None
    type: str
    text: str | None
    timestamp: str | None = None


def parse_webhook(payload: dict[str, Any]) -> list[InboundMessage]:
    """Extract user messages from a Cloud API ``messages`` webhook.

    Status callbacks (sent/delivered/read) carry no ``messages`` key and are ignored.
    Button and list replies are flattened to their visible title so the dialog
    engine treats them like typed text.
    """
    out: list[InboundMessage] = []
    if payload.get("object") != "whatsapp_business_account":
        return out
    for entry in payload.get("entry", []):
        for change in entry.get("changes", []):
            value = change.get("value", {})
            names = {c.get("wa_id"): c.get("profile", {}).get("name") for c in value.get("contacts", [])}
            for msg in value.get("messages", []):
                mtype = msg.get("type", "unknown")
                text: str | None = None
                if mtype == "text":
                    text = msg.get("text", {}).get("body")
                elif mtype == "interactive":
                    inter = msg.get("interactive", {})
                    reply = inter.get("button_reply") or inter.get("list_reply") or {}
                    text = reply.get("title") or reply.get("id")
                elif mtype == "button":
                    text = msg.get("button", {}).get("text")
                sender = msg.get("from", "")
                if not msg.get("id") or not sender:
                    continue
                out.append(InboundMessage(msg["id"], sender, names.get(sender), mtype, text, msg.get("timestamp")))
    return out


class Sender(Protocol):
    def send_text(self, to: str, body: str) -> None: ...


class DryRunSender:
    """Logs and records messages instead of sending them (default until DRY_RUN=0)."""

    def __init__(self) -> None:
        self.sent: list[tuple[str, str]] = []

    def send_text(self, to: str, body: str) -> None:
        self.sent.append((to, body))
        log.info("whatsapp_send_dry_run", extra={"to": mask_phone(to), "chars": len(body)})


class SendError(RuntimeError):
    pass


class CloudAPISender:
    """POST /{phone_number_id}/messages with retries on 429 and 5xx."""

    RETRYABLE = {429, 500, 502, 503, 504}

    def __init__(
        self,
        access_token: str,
        phone_number_id: str,
        api_version: str = "v21.0",
        client: httpx.Client | None = None,
        attempts: int = 3,
        backoff: float = 0.5,
        sleep: Callable[[float], None] = time.sleep,
    ):
        self._client = client or httpx.Client(timeout=10)
        self._url = f"https://graph.facebook.com/{api_version}/{phone_number_id}/messages"
        self._headers = {"Authorization": f"Bearer {access_token}"}
        self._attempts = attempts
        self._backoff = backoff
        self._sleep = sleep

    def send_text(self, to: str, body: str) -> None:
        payload = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": to,
            "type": "text",
            "text": {"preview_url": False, "body": body[:4096]},
        }
        last: str = ""
        for attempt in range(1, self._attempts + 1):
            try:
                resp = self._client.post(self._url, json=payload, headers=self._headers)
            except httpx.TransportError as exc:
                last = type(exc).__name__
            else:
                if resp.status_code < 300:
                    log.info("whatsapp_sent", extra={"to": mask_phone(to), "attempt": attempt})
                    return
                last = f"HTTP {resp.status_code}: {resp.text[:200]}"
                if resp.status_code not in self.RETRYABLE:
                    break
            if attempt < self._attempts:
                self._sleep(self._backoff * 2 ** (attempt - 1))
        log.error("whatsapp_send_failed", extra={"to": mask_phone(to), "error": last})
        raise SendError(last)
