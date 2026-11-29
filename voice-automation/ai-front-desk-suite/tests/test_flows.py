from datetime import timedelta

from conftest import SECRET, retell_post, twilio_post

from app import compliance, providers
from app.db import Contact, Enrollment, Message, Session, utcnow
from app.sequences import run_due

CALLER = "+15125550123"


def missed(client, sid="CA1", status="no-answer", caller=CALLER):
    return twilio_post(client, "/twilio/voice/dial-result",
                       {"CallSid": sid, "From": caller, "To": "+15125550199", "DialCallStatus": status})


# ---------- missed-call text-back
def test_incoming_call_rings_owner_first(client):
    r = twilio_post(client, "/twilio/voice/incoming", {"CallSid": "CA1", "From": CALLER})
    assert '<Dial timeout="18" action="https://voice.test/twilio/voice/dial-result"' in r.text


def test_missed_call_sends_one_text_back(client):
    r = missed(client)
    assert "<Say" in r.text and "<Hangup/>" in r.text
    assert providers.twilio.sent == [{"to": CALLER, "body": providers.twilio.sent[0]["body"]}]
    assert "Sorry we missed your call" in providers.twilio.sent[0]["body"]
    missed(client, sid="CA2")  # calls again 5 minutes later: no second text
    assert len(providers.twilio.sent) == 1


def test_answered_call_sends_nothing(client):
    assert "<Hangup/>" in missed(client, status="completed").text
    assert providers.twilio.sent == []


def test_forged_twilio_request_is_rejected(client):
    r = client.post("/twilio/voice/dial-result", data={"CallSid": "X", "From": CALLER, "DialCallStatus": "busy"},
                    headers={"X-Twilio-Signature": "forged"})
    assert r.status_code == 403


def test_quiet_hours_queue_the_text(client, monkeypatch):
    monkeypatch.setattr(compliance, "in_quiet_hours", lambda now: True)
    missed(client)
    assert providers.twilio.sent == []
    with Session() as db:
        msg = db.query(Message).one()
        assert msg.status == "queued" and msg.scheduled_for is not None
        monkeypatch.setattr(compliance, "in_quiet_hours", lambda now: False)
        assert compliance.flush_queue(db, now=utcnow() + timedelta(days=1)) == 1
    assert len(providers.twilio.sent) == 1


# ---------- opt-out handling
def test_stop_blocks_all_future_texts_and_start_restores(client):
    sms = lambda body: twilio_post(client, "/twilio/sms/inbound", {"From": CALLER, "Body": body})
    sms("STOP")
    missed(client)
    assert providers.twilio.sent == []
    assert client.post("/recovery/enroll", json={"phone": CALLER, "sequence": "no_show"}, headers=SECRET).status_code == 409
    sms("START")
    missed(client, sid="CA9")
    assert len(providers.twilio.sent) == 1


# ---------- speed to lead
def test_lead_gets_text_and_ai_call_within_seconds(client):
    assert client.post("/leads", json={"name": "Maria Lopez", "phone": "512-555-0177"}).status_code == 401
    r = client.post("/leads", json={"name": "Maria Lopez", "phone": "512-555-0177", "service": "AC not cooling",
                                    "source": "facebook"}, headers=SECRET)
    body = r.json()
    assert r.status_code == 201 and body["text"] == "sent" and body["call_id"]
    assert body["response_seconds"] < 2
    call = providers.retell.calls[0]
    assert call["to_number"] == "+15125550177"
    assert call["retell_llm_dynamic_variables"] == {"customer_name": "Maria", "service": "AC not cooling",
                                                    "business_name": "Cool Breeze HVAC"}
    assert all(isinstance(v, str) for v in call["retell_llm_dynamic_variables"].values())


def test_lead_at_night_is_texted_in_the_morning_and_not_called(client, monkeypatch):
    monkeypatch.setattr(compliance, "in_quiet_hours", lambda now: True)
    body = client.post("/leads", json={"name": "Sam", "phone": "+15125550178"}, headers=SECRET).json()
    assert body["text"] == "queued" and body["call_id"] is None
    assert providers.retell.calls == []


def test_bad_phone_number_explains_format(client):
    r = client.post("/leads", json={"name": "Sam", "phone": "12"}, headers=SECRET)
    assert r.status_code == 422 and "E.164" in r.json()["detail"]


# ---------- AI receptionist functions
def call_fn(client, name, args, **call):
    payload = {"name": name, "args": args, "call": {"call_id": "call_1", "direction": "inbound",
                                                    "from_number": CALLER, **call}}
    return retell_post(client, "/retell/functions", payload).json()


def test_receptionist_checks_and_books_a_window(client):
    windows = call_fn(client, "check_availability", {"day": "soonest"})["windows"]
    assert 1 <= len(windows) <= 3 and "between" in windows[0]["spoken"]
    res = call_fn(client, "book_appointment", {"window_id": windows[0]["window_id"], "name": "Dana Cole",
                                               "service": "AC repair", "address": "12 Oak St"})
    assert res["result"].startswith("Booked for")
    assert "You're booked" in providers.twilio.sent[-1]["body"]
    again = call_fn(client, "book_appointment", {"window_id": windows[0]["window_id"], "name": "Other"})
    assert "just taken" in again["result"]
    later = call_fn(client, "check_availability", {"day": "soonest"})["windows"]
    assert windows[0]["window_id"] not in [w["window_id"] for w in later]


def test_take_message_notifies_owner(client):
    res = call_fn(client, "take_message", {"name": "Joe", "reason": "Wants a quote for a new unit"})
    assert "call back" in res["result"]
    assert providers.twilio.sent[-1]["to"] == "+15125550100"
    assert "new unit" in providers.twilio.sent[-1]["body"]


def test_unsigned_function_call_is_rejected(client):
    assert client.post("/retell/functions", json={"name": "check_availability"}).status_code == 401


# ---------- revenue recovery
def test_lead_not_booked_on_call_gets_followup_sequence(client):
    lead = client.post("/leads", json={"name": "Maria", "phone": "+15125550177", "service": "duct cleaning"},
                       headers=SECRET).json()
    retell_post(client, "/retell/webhook", {"event": "call_analyzed", "call": {
        "call_id": lead["call_id"], "direction": "outbound", "to_number": "+15125550177",
        "metadata": {"lead_id": str(lead["lead_id"])}, "call_analysis": {"call_summary": "Asked for pricing."}}})
    with Session() as db:
        e = db.query(Enrollment).one()
        assert e.sequence == "lead_followup"
        assert run_due(db, now=utcnow() + timedelta(hours=2)) == 1
    assert "duct cleaning" in providers.twilio.sent[-1]["body"]


def test_no_show_sequence_runs_and_stops_on_reply(client):
    r = client.post("/recovery/enroll", json={"phone": CALLER, "name": "Dana Cole", "sequence": "no_show",
                                              "context": {"service": "furnace tune-up"}}, headers=SECRET)
    assert r.status_code == 201
    with Session() as db:
        assert run_due(db, now=utcnow()) == 0                       # first step waits 30 minutes
        assert run_due(db, now=utcnow() + timedelta(minutes=31)) == 1
    assert providers.twilio.sent[-1]["body"].startswith("Hi Dana, it's Cool Breeze HVAC. Sorry we missed you")
    twilio_post(client, "/twilio/sms/inbound", {"From": CALLER, "Body": "yes"})
    with Session() as db:
        assert db.query(Enrollment).one().stopped == "replied"
        assert run_due(db, now=utcnow() + timedelta(days=5)) == 0


def test_unknown_sequence_is_a_clear_error(client):
    r = client.post("/recovery/enroll", json={"phone": CALLER, "sequence": "spam"}, headers=SECRET)
    assert r.status_code == 422 and "no_show" in r.json()["detail"]


# ---------- operations metrics
def test_ops_metrics_count_recovered_missed_calls(client):
    missed(client)
    windows = call_fn(client, "check_availability", {})["windows"]
    call_fn(client, "book_appointment", {"window_id": windows[0]["window_id"], "name": "Dana"})
    client.post("/leads", json={"name": "Maria", "phone": "+15125550177"}, headers=SECRET)
    m = client.get("/ops/metrics", headers=SECRET).json()
    assert m["missed_calls"] == 1 and m["missed_callers_who_booked"] == 1
    assert m["textbacks_sent"] == 1 and m["leads"] == 1 and m["ai_bookings"] == 1
    assert m["estimated_recovered_revenue"] == 350
    with Session() as db:
        assert db.query(Contact).count() == 2
