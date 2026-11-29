"""Small, typed client for the GoHighLevel (LeadConnector) API v2.

Auth: a Private Integration token or an OAuth sub-account (location) access token.
Every request carries `Version: 2021-07-28`. 429 and 5xx responses are retried with backoff,
honouring `Retry-After` when present.
"""
from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Any

import httpx

BASE_URL = "https://services.leadconnectorhq.com"
API_VERSION = "2021-07-28"


class GHLError(RuntimeError):
    def __init__(self, status: int, message: str):
        super().__init__(f"GoHighLevel API {status}: {message}")
        self.status = status


@dataclass
class GHLClient:
    token: str
    location_id: str
    client: httpx.Client | None = None
    max_retries: int = 4
    sleep: Any = time.sleep  # injectable for tests

    def __post_init__(self):
        self.client = self.client or httpx.Client(base_url=BASE_URL, timeout=15)

    # ------------------------------------------------------------------ transport
    def _request(self, method: str, path: str, **kwargs) -> dict:
        headers = {"Authorization": f"Bearer {self.token}", "Version": API_VERSION, "Accept": "application/json"}
        for attempt in range(self.max_retries + 1):
            r = self.client.request(method, path, headers=headers, **kwargs)
            if r.status_code == 429 or r.status_code >= 500:
                if attempt == self.max_retries:
                    break
                wait = float(r.headers.get("Retry-After", 2 ** attempt))
                self.sleep(min(wait, 30))
                continue
            if r.status_code == 401:
                raise GHLError(401, "token rejected - check the Private Integration token or refresh the OAuth token")
            if r.status_code == 403:
                raise GHLError(403, "token lacks a required scope for this location (e.g. contacts.write)")
            if r.status_code >= 400:
                try:
                    detail = r.json().get("message", r.text)
                except ValueError:
                    detail = r.text
                raise GHLError(r.status_code, str(detail))
            return r.json() if r.content else {}
        raise GHLError(r.status_code, "rate limited or unavailable after retries")

    # ------------------------------------------------------------------ contacts
    def upsert_contact(self, *, phone: str | None = None, email: str | None = None, first_name: str = "",
                       last_name: str = "", source: str = "", tags: list[str] | None = None,
                       custom_fields: dict[str, str] | None = None) -> dict:
        """Create or update by phone/email, following the location's duplicate-contact settings."""
        if not (phone or email):
            raise ValueError("Upsert needs a phone or an email to match on.")
        body: dict[str, Any] = {"locationId": self.location_id, "firstName": first_name, "lastName": last_name}
        if phone:
            body["phone"] = phone
        if email:
            body["email"] = email
        if source:
            body["source"] = source
        if tags:
            body["tags"] = tags  # note: upsert replaces tags; use add_tags to append
        if custom_fields:
            body["customFields"] = [{"id": k, "field_value": v} for k, v in custom_fields.items()]
        return self._request("POST", "/contacts/upsert", json=body)

    def add_tags(self, contact_id: str, tags: list[str]) -> dict:
        return self._request("POST", f"/contacts/{contact_id}/tags", json={"tags": tags})

    def add_note(self, contact_id: str, body: str) -> dict:
        return self._request("POST", f"/contacts/{contact_id}/notes", json={"body": body})

    def get_contact(self, contact_id: str) -> dict:
        return self._request("GET", f"/contacts/{contact_id}")["contact"]

    # ------------------------------------------------------------------ pipeline
    def create_opportunity(self, *, contact_id: str, pipeline_id: str, stage_id: str, name: str,
                           value: float = 0, status: str = "open") -> dict:
        return self._request("POST", "/opportunities/", json={
            "locationId": self.location_id, "contactId": contact_id, "pipelineId": pipeline_id,
            "pipelineStageId": stage_id, "name": name, "monetaryValue": value, "status": status})

    def move_opportunity(self, opportunity_id: str, stage_id: str, status: str | None = None) -> dict:
        body: dict[str, Any] = {"pipelineStageId": stage_id}
        if status:
            body["status"] = status
        return self._request("PUT", f"/opportunities/{opportunity_id}", json=body)
