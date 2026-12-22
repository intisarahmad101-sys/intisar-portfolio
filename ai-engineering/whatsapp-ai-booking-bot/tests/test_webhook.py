import json

from tests.conftest import ADMIN, post_signed, wa_payload

AUTH = {"Authorization": f"Bearer {ADMIN}"}


def test_health(client):
    assert client.get("/healthz").json() == {"status": "ok", "llm": "rules", "dry_run": True}


def test_subscription_verification(client):
    ok = client.get("/webhook", params={"hub.mode": "subscribe", "hub.verify_token": "verify-me", "hub.challenge": "42"})
    assert ok.status_code == 200 and ok.text == "42"
    bad = client.get("/webhook", params={"hub.mode": "subscribe", "hub.verify_token": "nope", "hub.challenge": "42"})
    assert bad.status_code == 403


def test_rejects_unsigned_and_wrongly_signed(client, sender):
    body = json.dumps(wa_payload("hi")).encode()
    assert client.post("/webhook", content=body).status_code == 401
    assert post_signed(client, wa_payload("hi"), secret="wrong").status_code == 401
    assert sender.sent == []


def test_rejects_non_json(client):
    from app.security import sign
    from tests.conftest import SECRET
    resp = client.post("/webhook", content=b"not json", headers={"X-Hub-Signature-256": sign(SECRET, b"not json")})
    assert resp.status_code == 400


def test_text_message_gets_reply(client, sender):
    resp = post_signed(client, wa_payload("what are your hours?"))
    assert resp.json() == {"status": "ok", "processed": 1, "duplicates": 0, "rate_limited": 0, "replied": 1}
    to, body = sender.sent[-1]
    assert to == "15125550111" and "Monday to Saturday" in body


def test_duplicate_delivery_is_processed_once(client, sender):
    payload = wa_payload("book tomorrow at 10am", msg_id="wamid.SAME")
    first, second = post_signed(client, payload), post_signed(client, payload)
    assert first.json()["processed"] == 1
    assert second.json()["duplicates"] == 1 and second.json()["processed"] == 0
    assert sum("You're booked" in b for _, b in sender.sent) == 1


def test_rate_limit_per_sender(client, sender, clock):
    results = [post_signed(client, wa_payload("hi")).json() for _ in range(7)]
    assert sum(r["rate_limited"] for r in results) == 2
    # another number is unaffected
    assert post_signed(client, wa_payload("hi", wa_id="15125550999")).json()["processed"] == 1
    clock.t += 30  # tokens refill over time
    assert post_signed(client, wa_payload("hi")).json()["processed"] == 1


def test_status_callbacks_and_foreign_objects_are_ignored(client, sender):
    status = wa_payload("x")
    value = status["entry"][0]["changes"][0]["value"]
    del value["messages"]
    value["statuses"] = [{"id": "wamid.X", "status": "delivered"}]
    assert post_signed(client, status).json()["processed"] == 0
    assert post_signed(client, {"object": "page", "entry": []}).json()["processed"] == 0
    assert sender.sent == []


def test_non_text_message_gets_polite_reply(client, sender):
    post_signed(client, wa_payload(mtype="image", extra={"image": {"id": "media1"}}))
    assert "only read text" in sender.sent[-1][1]


def test_interactive_button_reply_is_understood(client, sender):
    extra = {"interactive": {"type": "button_reply", "button_reply": {"id": "hours", "title": "Opening hours"}}}
    post_signed(client, wa_payload(mtype="interactive", extra=extra))
    assert "Monday to Saturday" in sender.sent[-1][1]


def test_admin_requires_token(client):
    assert client.get("/admin/handoffs").status_code == 401
    assert client.get("/admin/handoffs", headers={"Authorization": "Bearer wrong"}).status_code == 401


def test_handoff_lifecycle_through_admin_api(client, sender):
    post_signed(client, wa_payload("let me speak to a human"))
    [handoff] = client.get("/admin/handoffs", headers=AUTH).json()
    assert handoff["status"] == "open" and handoff["transcript"][0]["body"] == "let me speak to a human"

    # bot stays silent while staff own the chat
    sent_before = len(sender.sent)
    post_signed(client, wa_payload("are you there?"))
    assert len(sender.sent) == sent_before

    r = client.post(f"/admin/handoffs/{handoff['id']}/reply", json={"text": "Hi Dana, this is Maria."}, headers=AUTH)
    assert r.json() == {"status": "sent"} and sender.sent[-1][1] == "Hi Dana, this is Maria."

    r = client.post(f"/admin/handoffs/{handoff['id']}/resolve", headers=AUTH)
    assert r.json()["status"] == "resolved" and "assistant is back" in sender.sent[-1][1]
    assert client.post(f"/admin/handoffs/{handoff['id']}/reply", json={"text": "x"}, headers=AUTH).status_code == 409
    assert client.post("/admin/handoffs/999/reply", json={"text": "x"}, headers=AUTH).status_code == 404
    assert client.post("/admin/handoffs/999/resolve", headers=AUTH).status_code == 404

    post_signed(client, wa_payload("hi"))
    assert sender.sent[-1][1].startswith("Hi Dana!")


def test_admin_appointments(client):
    post_signed(client, wa_payload("book a cleaning tomorrow at 9am"))
    rows = client.get("/admin/appointments", params={"day": "2026-12-22"}, headers=AUTH).json()
    assert rows[0]["service"] == "Cleaning" and rows[0]["start"].startswith("2026-12-22T09:00")
    assert rows[0]["wa"] == "***0111"
    assert client.get("/admin/appointments", headers=AUTH).json() == []


def test_failed_send_does_not_fail_webhook(settings, clock):
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.whatsapp import SendError
    from tests.conftest import NOW

    class Broken:
        def send_text(self, to, body):
            raise SendError("HTTP 500")

    with TestClient(create_app(settings, sender=Broken(), now=lambda: NOW, clock=clock)) as c:
        r = post_signed(c, wa_payload("hi"))
        assert r.status_code == 200 and r.json()["replied"] == 0
        c.post("/webhook", content=b"")  # unsigned
        post_signed(c, wa_payload("human please"))
        hid = c.get("/admin/handoffs", headers=AUTH).json()[0]["id"]
        assert c.post(f"/admin/handoffs/{hid}/reply", json={"text": "hey"}, headers=AUTH).status_code == 502
