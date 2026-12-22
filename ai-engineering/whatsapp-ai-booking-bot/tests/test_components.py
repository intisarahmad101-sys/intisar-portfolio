import httpx
import pytest

from app.config import Settings
from app.knowledge import KnowledgeBase
from app.logs import JsonFormatter, configure, mask_phone
from app.ratelimit import TokenBucket
from app.security import check_bearer, sign, verify_meta_signature
from app.whatsapp import CloudAPISender, SendError


def test_signature_round_trip():
    body = b'{"a":1}'
    header = sign("s3cret", body)
    assert header.startswith("sha256=") and verify_meta_signature("s3cret", body, header)
    assert not verify_meta_signature("s3cret", body + b" ", header)
    assert not verify_meta_signature("", body, header)  # unset secret fails closed
    assert not verify_meta_signature("s3cret", body, None)
    assert not verify_meta_signature("s3cret", body, "md5=abc")


def test_check_bearer():
    assert check_bearer("t", "Bearer t")
    assert not check_bearer("t", "Bearer x") and not check_bearer("", "Bearer ") and not check_bearer("t", None)


def test_token_bucket():
    now = [0.0]
    bucket = TokenBucket(2, 5, clock=lambda: now[0])
    assert bucket.allow("a") and bucket.allow("a") and not bucket.allow("a")
    now[0] = 5
    assert bucket.allow("a") and not bucket.allow("a")
    with pytest.raises(ValueError):
        TokenBucket(0, 1)


def test_settings_from_env():
    s = Settings.from_env({
        "WHATSAPP_APP_SECRET": "x", "DRY_RUN": "0", "OPEN_WEEKDAYS": "0-4,6", "SLOT_MINUTES": "15",
        "LLM_PROVIDER": "OpenAI",
    })
    assert s.app_secret == "x" and s.dry_run is False and s.open_weekdays == (0, 1, 2, 3, 4, 6)
    assert s.slot_minutes == 15 and s.llm_provider == "openai"
    d = Settings.from_env({})
    assert d.dry_run is True and d.open_weekdays == (0, 1, 2, 3, 4, 5)


def test_knowledge_base(kb):
    top = kb.search("parking address")[0][1]
    assert "Main Street" in top.answer
    assert kb.search("zzzz") == []
    assert kb.find_service("I need two fillings").name == "Filling"
    assert kb.find_service("my tooth is broken tooth pain").name == "Emergency visit"
    assert kb.find_service("hello") is None
    assert "• Cleaning (30 min, $90)" in kb.service_menu()
    tiny = KnowledgeBase.from_dict({"business": {"name": "X"}})
    assert tiny.search("hours") == [] and tiny.closed_dates == []


def test_json_logs(capsys):
    import logging
    logger = configure("DEBUG")
    logger.info("hello", extra={"wa": mask_phone("15125550111")})
    record = logging.LogRecord("wabot", logging.ERROR, "", 0, "boom", (), None)
    try:
        raise RuntimeError("x")
    except RuntimeError:
        import sys
        record.exc_info = sys.exc_info()
    assert '"error"' in JsonFormatter().format(record)
    assert mask_phone("12") == "***"


def _sender(handler, attempts=3):
    sleeps = []
    s = CloudAPISender("tok", "PNID", "v21.0", client=httpx.Client(transport=httpx.MockTransport(handler)),
                       attempts=attempts, sleep=sleeps.append)
    return s, sleeps


def test_cloud_api_sender_payload():
    seen = {}

    def handler(request):
        import json
        seen["url"], seen["auth"], seen["body"] = str(request.url), request.headers["authorization"], json.loads(request.content)
        return httpx.Response(200, json={"messages": [{"id": "wamid.OUT"}]})

    s, sleeps = _sender(handler)
    s.send_text("15125550111", "hello")
    assert seen["url"] == "https://graph.facebook.com/v21.0/PNID/messages" and seen["auth"] == "Bearer tok"
    assert seen["body"]["to"] == "15125550111" and seen["body"]["text"]["body"] == "hello"
    assert sleeps == []


def test_cloud_api_sender_retries_then_succeeds():
    codes = iter([503, 429, 200])
    s, sleeps = _sender(lambda r: httpx.Response(next(codes)))
    s.send_text("1", "x")
    assert sleeps == [0.5, 1.0]


def test_cloud_api_sender_gives_up():
    s, _ = _sender(lambda r: httpx.Response(400, text="bad number"))
    with pytest.raises(SendError, match="400"):
        s.send_text("1", "x")

    def boom(request):
        raise httpx.ConnectError("down")
    s, sleeps = _sender(boom, attempts=2)
    with pytest.raises(SendError):
        s.send_text("1", "x")
    assert sleeps == [0.5]
