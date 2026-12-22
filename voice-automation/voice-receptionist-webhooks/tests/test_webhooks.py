import json

from tests.conftest import AUTH, CALLER, EPOCH, signed, vapi_end, vapi_tool

TRANSCRIPT = """AI: Lakeside Auto Repair, how can I help?
User: Hi, this is Dana. My brakes are squealing, can I book a brake service tomorrow?
AI: I have 8 AM, 9 AM or 10 AM.
User: 9 AM please. How much will it cost roughly?
AI: You're booked."""


def test_health(client):
    body = client.get("/healthz").json()
    assert body["business"] == "Lakeside Auto Repair" and body["crm"] == "InMemoryCRM"
    assert body["tools"] == ["check_availability", "book_appointment", "take_message", "transfer"]


def test_signature_required(client):
    payload = vapi_tool("check_availability", {})
    assert client.post("/webhooks/vapi", json=payload).status_code == 401
    assert signed(client, "/webhooks/vapi", payload, secret="wrong").status_code == 401
    stale = signed(client, "/webhooks/vapi", payload, ts=EPOCH - 3600)
    assert stale.status_code == 401 and "tolerance" in stale.json()["detail"]
    r = client.post("/webhooks/vapi", content=b"{}", headers={"X-Signature": "abc", "X-Signature-Timestamp": "x"})
    assert r.status_code == 401


def test_bad_bodies(client):
    from app.security import compute_signature
    for body in (b"not json", b"[1, 2]"):
        h = {"X-Signature-Timestamp": str(EPOCH), "X-Signature": compute_signature("whsec-test", str(EPOCH), body)}
        assert client.post("/webhooks/vapi", content=body, headers=h).status_code == 400


def test_vapi_tool_calls_and_end_of_call_report(client, crm):
    r = signed(client, "/webhooks/vapi", vapi_tool("check_availability", {"date": "tomorrow", "service": "brakes"}))
    [res] = r.json()["results"]
    assert res["toolCallId"] == "tc_1" and json.loads(res["result"])["date"] == "2026-12-22"

    booking = vapi_tool("book_appointment", json.dumps({"name": "Dana Cole", "start": "2026-12-22T09:00",
                                                        "service": "Brake service"}), tc_id="tc_2")
    first = json.loads(signed(client, "/webhooks/vapi", booking).json()["results"][0]["result"])
    retry = json.loads(signed(client, "/webhooks/vapi", booking).json()["results"][0]["result"])
    assert first["ok"] and first == retry  # platform retry does not double-book

    end = signed(client, "/webhooks/vapi", vapi_end(TRANSCRIPT)).json()
    assert end["outcome"] == "booked" and end["grade"] == "hot" and end["crm_synced"] is True
    assert signed(client, "/webhooks/vapi", vapi_end(TRANSCRIPT)).json()["duplicate"] is True

    [(cid, contact)] = crm.contacts.items()
    assert contact["phone"] == CALLER and contact["name"] == "Dana Cole"
    assert {"ai-receptionist", "lead-hot", "outcome-booked", "service-brake-service"} <= set(contact["tags"])
    assert "Lead score" in crm.notes[cid][0] and len(crm.notes[cid]) == 1
    assert crm.opportunities[0]["stage"] == "booked" and crm.opportunities[0]["value"] == 380


def test_vapi_duration_from_timestamps_and_ignored_types(client):
    msg = vapi_end("User: wrong number sorry", call_id="call_x")
    del msg["message"]["durationSeconds"]
    msg["message"].update({"startedAt": "2026-12-21T17:00:00Z", "endedAt": "2026-12-21T17:00:06Z"})
    out = signed(client, "/webhooks/vapi", msg).json()
    assert out["grade"] == "cold" and out["outcome"] == "abandoned"
    assert signed(client, "/webhooks/vapi", {"message": {"type": "status-update"}}).json()["status"] == "ignored"


def test_retell_functions_and_events(client, crm):
    call = {"call_id": "re_1", "from_number": "(303) 555-0177"}
    r = signed(client, "/webhooks/retell/functions",
               {"name": "take_message", "call": call, "args": {"message": "Quote for 4 new tires", "name": "Lee Park"}})
    assert r.json()["ok"] is True
    ignored = signed(client, "/webhooks/retell/events", {"event": "call_started", "call": call})
    assert ignored.json()["status"] == "ignored"
    ended = signed(client, "/webhooks/retell/events", {"event": "call_ended", "call": {
        **call, "transcript": "Agent: Hello\nUser: I need a quote for new tires today, how much?",
        "start_timestamp": 1766336700000, "end_timestamp": 1766336790000}}).json()
    assert ended["outcome"] == "message_taken" and ended["crm_synced"]
    assert signed(client, "/webhooks/retell/events", {"event": "call_analyzed", "call": call}).json()["duplicate"]
    contact = next(iter(crm.contacts.values()))
    assert contact["phone"] == "+13035550177" and "outcome-message-taken" in contact["tags"]


def test_generic_endpoints(client):
    h = {"X-Call-Id": "g_1", "X-Caller-Number": "+13035550188", "X-Tool-Call-Id": "t1"}
    r = signed(client, "/tools/transfer", {"department": "towing"}, headers=h)
    assert r.json()["destination"] == "+13035550199"
    end = signed(client, "/calls/g_1/end", {"transcript": "User: my car broke down, need a tow", "duration_seconds": 30})
    assert end.json()["outcome"] == "transferred"
    assert signed(client, "/calls/g_1/end", {"duration_seconds": -1}).status_code == 422


def test_call_without_phone_skips_crm(client, crm):
    out = signed(client, "/calls/anon/end", {"transcript": "User: just asking your hours"}).json()
    assert out["crm_synced"] is True and crm.contacts == {}
    call = client.get("/admin/calls/anon", headers=AUTH).json()
    assert call["crm_status"] == "skipped"


def test_crm_outage_goes_to_outbox_and_replays(client, crm, sleeps):
    signed(client, "/webhooks/vapi", vapi_tool("book_appointment", {"name": "Sam Ray", "start": "2026-12-22T10:00"},
                                               call_id="c_out", tc_id="b1"))
    crm.fail_next = 10  # longer than the retry budget
    out = signed(client, "/webhooks/vapi", vapi_end(TRANSCRIPT, call_id="c_out")).json()
    assert out["crm_synced"] is False and len(sleeps) == 3  # 4 attempts, 3 backoffs
    [entry] = client.get("/admin/outbox", headers=AUTH).json()
    assert entry["call_id"] == "c_out" and "TransientError" in entry["last_error"]

    crm.fail_next = 0
    assert client.post("/admin/outbox/retry", headers=AUTH).json() == {"synced": 1, "failed": 0}
    assert client.get("/admin/outbox", headers=AUTH).json() == []
    assert client.get("/admin/calls/c_out", headers=AUTH).json()["crm_status"] == "synced"
    assert len(crm.opportunities) == 1


def test_admin_api(client):
    assert client.get("/admin/calls").status_code == 401
    signed(client, "/webhooks/vapi", vapi_tool("take_message", {"message": "call me"}, call_id="c9"))
    signed(client, "/webhooks/vapi", vapi_end("User: please call me back about my invoice", call_id="c9"))
    calls = client.get("/admin/calls", headers=AUTH).json()
    assert calls[0]["call_id"] == "c9"
    assert client.get("/admin/calls", params={"grade": "hot"}, headers=AUTH).json() == []
    detail = client.get("/admin/calls/c9", headers=AUTH).json()
    assert detail["events"][0]["tool"] == "take_message" and detail["analysis"]["outcome"] == "message_taken"
    assert client.get("/admin/calls/nope", headers=AUTH).status_code == 404
    assert client.get("/admin/messages", headers=AUTH).json()[0]["body"] == "call me"
    assert len(client.get("/admin/messages", params={"status": ""}, headers=AUTH).json()) == 1
    assert [t["function"]["name"] for t in client.get("/admin/tools", headers=AUTH).json()][0] == "check_availability"
