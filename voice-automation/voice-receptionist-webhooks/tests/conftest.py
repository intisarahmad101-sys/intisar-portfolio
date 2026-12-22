import json
from datetime import datetime
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from app.config import Business, Settings
from app.crm import InMemoryCRM
from app.db import Database
from app.main import create_app
from app.scheduling import Scheduler
from app.security import compute_signature
from app.tools import ToolExecutor

TZ = ZoneInfo("America/Denver")
NOW = datetime(2026, 12, 21, 10, 5, tzinfo=TZ)  # Monday
EPOCH = 1_766_336_700
SECRET = "whsec-test"
ADMIN = "admin-test"
AUTH = {"Authorization": f"Bearer {ADMIN}"}
CALLER = "+13035550123"


@pytest.fixture
def settings(tmp_path):
    return Settings(webhook_secret=SECRET, admin_token=ADMIN, database_path=str(tmp_path / "r.db"))


@pytest.fixture
def business(settings):
    return Business.load(settings.business_path)


@pytest.fixture
def db():
    d = Database(":memory:")
    yield d
    d.close()


@pytest.fixture
def clock_now():
    return {"now": NOW}


@pytest.fixture
def scheduler(db, business, clock_now):
    return Scheduler(db, business, lambda: clock_now["now"])


@pytest.fixture
def tools(db, business, scheduler):
    return ToolExecutor(db, business, scheduler)


@pytest.fixture
def crm():
    return InMemoryCRM()


@pytest.fixture
def sleeps():
    return []


@pytest.fixture
def client(settings, crm, sleeps, clock_now):
    app = create_app(settings, crm=crm, now=lambda: clock_now["now"], clock=lambda: EPOCH, sleep=sleeps.append)
    with TestClient(app) as c:
        yield c


def signed(client, path, payload, secret=SECRET, ts=EPOCH, headers=None):
    body = json.dumps(payload).encode()
    h = {"X-Signature-Timestamp": str(ts), "X-Signature": compute_signature(secret, str(ts), body),
         "Content-Type": "application/json", **(headers or {})}
    return client.post(path, content=body, headers=h)


def vapi_tool(name, args, call_id="call_1", tc_id="tc_1", caller=CALLER):
    return {"message": {"type": "tool-calls", "call": {"id": call_id, "customer": {"number": caller}},
                        "toolCallList": [{"id": tc_id, "type": "function",
                                          "function": {"name": name, "arguments": args}}]}}


def vapi_end(transcript, call_id="call_1", caller=CALLER, duration=95):
    return {"message": {"type": "end-of-call-report", "call": {"id": call_id, "customer": {"number": caller}},
                        "artifact": {"transcript": transcript}, "durationSeconds": duration}}
