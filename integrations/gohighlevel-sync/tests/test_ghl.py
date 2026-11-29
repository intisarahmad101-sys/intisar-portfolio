import json

import httpx
import pytest

from ghl import GHLClient, GHLError
from ghl.sync import lead_from_workflow, record_call_outcome


def make(handler, **kw):
    client = httpx.Client(base_url="https://services.leadconnectorhq.com", transport=httpx.MockTransport(handler))
    return GHLClient(token="pit-123", location_id="loc_1", client=client, sleep=lambda s: None, **kw)


def test_headers_and_upsert_body():
    seen = {}

    def handler(req):
        seen.update(method=req.method, path=req.url.path, headers=req.headers, body=json.loads(req.content))
        return httpx.Response(200, json={"contact": {"id": "c1"}, "new": True})

    out = make(handler).upsert_contact(phone="+15125550123", first_name="Maria", tags=["lead"],
                                       custom_fields={"cf_service": "AC repair"})
    assert out["contact"]["id"] == "c1"
    assert (seen["method"], seen["path"]) == ("POST", "/contacts/upsert")
    assert seen["headers"]["authorization"] == "Bearer pit-123"
    assert seen["headers"]["version"] == "2021-07-28"
    assert seen["body"] == {"locationId": "loc_1", "firstName": "Maria", "lastName": "", "phone": "+15125550123",
                            "tags": ["lead"], "customFields": [{"id": "cf_service", "field_value": "AC repair"}]}


def test_upsert_requires_phone_or_email():
    with pytest.raises(ValueError, match="phone or an email"):
        make(lambda r: httpx.Response(200)).upsert_contact(first_name="x")


def test_retries_429_using_retry_after():
    calls, waits = [], []

    def handler(req):
        calls.append(1)
        if len(calls) < 3:
            return httpx.Response(429, headers={"Retry-After": "1"})
        return httpx.Response(200, json={"contact": {"id": "c1"}})

    client = make(handler)
    client.sleep = waits.append
    assert client.get_contact("c1") == {"id": "c1"}
    assert len(calls) == 3 and waits == [1.0, 1.0]


def test_gives_up_after_max_retries():
    with pytest.raises(GHLError, match="after retries"):
        make(lambda r: httpx.Response(503), max_retries=2).get_contact("c1")


@pytest.mark.parametrize("status,hint", [(401, "token rejected"), (403, "scope"), (422, "phone is invalid")])
def test_errors_are_explained(status, hint):
    handler = lambda r: httpx.Response(status, json={"message": "phone is invalid"})
    with pytest.raises(GHLError, match=hint):
        make(handler).add_note("c1", "hi")


def test_lead_from_workflow_payload():
    lead = lead_from_workflow({"contact_id": "c9", "first_name": "Dana", "last_name": "Cole", "phone": "+15125550111",
                               "customData": {"service": "Furnace tune-up", "source": "Google LSA"}})
    assert (lead.name, lead.service, lead.source, lead.contact_id) == ("Dana Cole", "Furnace tune-up", "Google LSA", "c9")
    with pytest.raises(ValueError, match="contact.phone"):
        lead_from_workflow({"first_name": "x"})


def test_record_booked_call_creates_tagged_contact_note_and_opportunity():
    log = []

    def handler(req):
        body = json.loads(req.content) if req.content else None
        log.append((req.method, req.url.path, body))
        if req.url.path == "/contacts/upsert":
            return httpx.Response(200, json={"contact": {"id": "c1"}})
        if req.url.path == "/opportunities/":
            return httpx.Response(201, json={"opportunity": {"id": "o1"}})
        return httpx.Response(201, json={})

    out = record_call_outcome(make(handler), phone="+15125550111", name="Dana Cole", summary="Booked AC repair Tue.",
                              booked=True, pipeline_id="p1", booked_stage_id="s_booked", job_value=350,
                              service="AC repair")
    assert out == {"contact_id": "c1", "opportunity_id": "o1"}
    paths = [p for _, p, _ in log]
    assert paths == ["/contacts/upsert", "/contacts/c1/tags", "/contacts/c1/notes", "/opportunities/"]
    assert log[1][2] == {"tags": ["ai-call", "booked"]}
    assert log[3][2]["monetaryValue"] == 350 and log[3][2]["pipelineStageId"] == "s_booked"
