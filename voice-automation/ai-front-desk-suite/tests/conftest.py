import json
import os
import sys
import time
from pathlib import Path

os.environ.update(DATABASE_URL="sqlite:///./test_frontdesk.db", DRY_RUN="1", PUBLIC_BASE_URL="https://voice.test")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest
from fastapi.testclient import TestClient

from app import compliance, providers
from app.config import settings
from app.signatures import retell_signature, twilio_signature


@pytest.fixture()
def client(monkeypatch):
    from app.db import Base, engine
    from app.main import app
    Base.metadata.drop_all(engine)
    providers.twilio.sent.clear()
    providers.retell.calls.clear()
    monkeypatch.setattr(compliance, "in_quiet_hours", lambda now: False)
    with TestClient(app) as c:
        yield c
    Base.metadata.drop_all(engine)


def twilio_post(client, path, params):
    sig = twilio_signature(settings.twilio_token, settings.public_base_url + path, params)
    return client.post(path, data=params, headers={"X-Twilio-Signature": sig})


def retell_post(client, path, payload):
    raw = json.dumps(payload)
    sig = retell_signature(settings.retell_api_key, raw, int(time.time() * 1000))
    return client.post(path, content=raw, headers={"X-Retell-Signature": sig, "Content-Type": "application/json"})


SECRET = {"X-Webhook-Secret": settings.lead_webhook_secret}
