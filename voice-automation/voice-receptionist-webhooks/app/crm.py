"""CRM adapter interface (GoHighLevel-shaped) with an in-memory mock and a GoHighLevel client."""

from __future__ import annotations

import itertools
from dataclasses import dataclass, field
from typing import Protocol

import httpx

from .retry import PermanentError, TransientError


@dataclass
class Contact:
    phone: str
    name: str | None = None
    email: str | None = None
    source: str = "AI receptionist"


class CRMAdapter(Protocol):
    def upsert_contact(self, contact: Contact) -> str: ...

    def add_tags(self, contact_id: str, tags: list[str]) -> None: ...

    def add_note(self, contact_id: str, body: str) -> None: ...

    def create_opportunity(self, contact_id: str, title: str, value: float, stage: str) -> str: ...


@dataclass
class InMemoryCRM:
    """Behaves like a CRM for tests and local runs. ``fail_next`` simulates outages."""

    contacts: dict[str, dict] = field(default_factory=dict)
    notes: dict[str, list[str]] = field(default_factory=dict)
    opportunities: list[dict] = field(default_factory=list)
    fail_next: int = 0
    fail_permanently: bool = False
    calls: int = 0
    _ids: itertools.count = field(default_factory=lambda: itertools.count(1))

    def _maybe_fail(self) -> None:
        self.calls += 1
        if self.fail_permanently:
            raise PermanentError("401 invalid token")
        if self.fail_next > 0:
            self.fail_next -= 1
            raise TransientError("503 service unavailable")

    def upsert_contact(self, contact: Contact) -> str:
        self._maybe_fail()
        for cid, existing in self.contacts.items():
            if existing["phone"] == contact.phone:
                existing["name"] = contact.name or existing["name"]
                return cid
        cid = f"c_{next(self._ids)}"
        self.contacts[cid] = {"phone": contact.phone, "name": contact.name, "source": contact.source, "tags": []}
        return cid

    def add_tags(self, contact_id: str, tags: list[str]) -> None:
        self._maybe_fail()
        current = self.contacts[contact_id]["tags"]
        current.extend(t for t in tags if t not in current)

    def add_note(self, contact_id: str, body: str) -> None:
        self._maybe_fail()
        self.notes.setdefault(contact_id, []).append(body)

    def create_opportunity(self, contact_id: str, title: str, value: float, stage: str) -> str:
        self._maybe_fail()
        oid = f"o_{len(self.opportunities) + 1}"
        self.opportunities.append({"id": oid, "contact_id": contact_id, "title": title, "value": value, "stage": stage})
        return oid


class GoHighLevelCRM:
    """LeadConnector (GoHighLevel) API v2 with a Private Integration or location OAuth token.

    Scopes: ``contacts.write``, ``opportunities.write``. ``stage`` passed to
    ``create_opportunity`` is a pipeline stage id.
    """

    BASE_URL = "https://services.leadconnectorhq.com"
    API_VERSION = "2021-07-28"

    def __init__(self, token: str, location_id: str, pipeline_id: str, client: httpx.Client | None = None):
        self.location_id = location_id
        self.pipeline_id = pipeline_id
        self._client = client or httpx.Client(timeout=15)
        self._headers = {
            "Authorization": f"Bearer {token}",
            "Version": self.API_VERSION,
            "Accept": "application/json",
        }

    def _post(self, path: str, body: dict) -> dict:
        try:
            resp = self._client.post(self.BASE_URL + path, json=body, headers=self._headers)
        except httpx.TransportError as exc:
            raise TransientError(f"network error: {type(exc).__name__}") from exc
        if resp.status_code == 429 or resp.status_code >= 500:
            raise TransientError(f"HTTP {resp.status_code}")
        if resp.status_code >= 400:
            raise PermanentError(f"HTTP {resp.status_code}: {resp.text[:200]}")
        return resp.json() if resp.content else {}

    def upsert_contact(self, contact: Contact) -> str:
        body = {"locationId": self.location_id, "phone": contact.phone, "source": contact.source}
        if contact.name:
            parts = contact.name.split(maxsplit=1)
            body.update({"name": contact.name, "firstName": parts[0], "lastName": parts[1] if len(parts) > 1 else ""})
        if contact.email:
            body["email"] = contact.email
        return self._post("/contacts/upsert", body)["contact"]["id"]

    def add_tags(self, contact_id: str, tags: list[str]) -> None:
        self._post(f"/contacts/{contact_id}/tags", {"tags": tags})

    def add_note(self, contact_id: str, body: str) -> None:
        self._post(f"/contacts/{contact_id}/notes", {"body": body})

    def create_opportunity(self, contact_id: str, title: str, value: float, stage: str) -> str:
        data = self._post("/opportunities/", {
            "locationId": self.location_id,
            "pipelineId": self.pipeline_id,
            "pipelineStageId": stage,
            "contactId": contact_id,
            "name": title,
            "status": "open",
            "monetaryValue": value,
        })
        return data["opportunity"]["id"]
