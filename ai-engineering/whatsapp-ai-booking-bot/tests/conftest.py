import json
from datetime import datetime
from itertools import count
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from app.calendar import Calendar
from app.config import Settings
from app.dialog import BookingAssistant
from app.knowledge import KnowledgeBase
from app.llm import RuleBasedProvider
from app.main import create_app
from app.security import sign
from app.store import Store
from app.whatsapp import DryRunSender

TZ = ZoneInfo("America/Chicago")
# Monday 21 Dec 2026, 10:05 local time
NOW = datetime(2026, 12, 21, 10, 5, tzinfo=TZ)
SECRET = "test-app-secret"
ADMIN = "test-admin-token"


@pytest.fixture
def settings(tmp_path):
    return Settings(
        verify_token="verify-me",
        app_secret=SECRET,
        admin_token=ADMIN,
        database_path=str(tmp_path / "bot.db"),
        rate_limit_capacity=5,
        rate_limit_refill_seconds=10,
    )


@pytest.fixture
def kb(settings):
    return KnowledgeBase.load(settings.knowledge_base_path)


@pytest.fixture
def store():
    s = Store(":memory:")
    yield s
    s.close()


@pytest.fixture
def calendar(store, kb):
    return Calendar(store, "America/Chicago", 9, 17, 30, range(0, 6), kb.closed_dates, 21)


@pytest.fixture
def assistant(store, calendar, kb):
    return BookingAssistant(store, calendar, kb, RuleBasedProvider(kb), lambda: NOW)


class FakeClock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


@pytest.fixture
def clock():
    return FakeClock()


@pytest.fixture
def sender():
    return DryRunSender()


@pytest.fixture
def client(settings, sender, clock):
    app = create_app(settings, sender=sender, now=lambda: NOW, clock=clock)
    with TestClient(app) as c:
        yield c


_ids = count(1)


def wa_payload(text=None, wa_id="15125550111", name="Dana Cole", msg_id=None, mtype="text", extra=None):
    message = {"from": wa_id, "id": msg_id or f"wamid.TEST{next(_ids)}", "timestamp": "1766333100", "type": mtype}
    if mtype == "text":
        message["text"] = {"body": text}
    if extra:
        message.update(extra)
    return {
        "object": "whatsapp_business_account",
        "entry": [{
            "id": "WABA_ID",
            "changes": [{
                "field": "messages",
                "value": {
                    "messaging_product": "whatsapp",
                    "metadata": {"display_phone_number": "15125550199", "phone_number_id": "PNID"},
                    "contacts": [{"profile": {"name": name}, "wa_id": wa_id}],
                    "messages": [message],
                },
            }],
        }],
    }


def post_signed(client, payload, secret=SECRET):
    body = json.dumps(payload).encode()
    return client.post(
        "/webhook", content=body,
        headers={"X-Hub-Signature-256": sign(secret, body), "Content-Type": "application/json"},
    )
