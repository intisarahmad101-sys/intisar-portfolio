import json

import httpx
import pytest

from app.config import Settings
from app.crm import Contact, GoHighLevelCRM, InMemoryCRM
from app.db import Database
from app.logs import JsonFormatter, configure, mask
from app.main import _duration, build_crm, build_summarizer
from app.analysis import OpenAICompatibleSummarizer, RuleBasedSummarizer
from app.retry import PermanentError, TransientError, retry_call
from app.security import SignatureError, check_bearer, compute_signature, verify_signature
from app.sync import CallProcessor


def test_verify_signature_paths():
    body, ts = b'{"x":1}', "1000"
    sig = compute_signature("k", ts, body)
    verify_signature("k", body, sig, ts, now=1000)
    verify_signature("k", body, sig.removeprefix("sha256="), ts, now=1100)  # bare hex accepted
    for args, msg in [
        (("", body, sig, ts), "not configured"),
        (("k", body, None, ts), "missing"),
        (("k", body, sig, "abc"), "malformed"),
        (("k", body, sig, ts), "tolerance"),
        (("k", body + b" ", sig, ts), "mismatch"),
    ]:
        with pytest.raises(SignatureError, match=msg):
            verify_signature(*args, now=1000 if msg != "tolerance" else 5000)


def test_check_bearer():
    assert check_bearer("a", "Bearer a") and not check_bearer("a", "Bearer b")
    assert not check_bearer("", "Bearer ") and not check_bearer("a", None)


def test_retry_call():
    sleeps, calls = [], {"n": 0}

    def flaky():
        calls["n"] += 1
        if calls["n"] < 3:
            raise TransientError("503")
        return "ok"

    assert retry_call(flaky, attempts=4, base_delay=1, sleep=sleeps.append, rand=lambda: 1.0) == "ok"
    assert sleeps == [1, 2]
    with pytest.raises(TransientError):
        retry_call(lambda: (_ for _ in ()).throw(TransientError("x")), attempts=2, sleep=sleeps.append)
    with pytest.raises(PermanentError):
        retry_call(lambda: (_ for _ in ()).throw(PermanentError("401")), attempts=5, sleep=lambda s: pytest.fail())
    with pytest.raises(ValueError):
        retry_call(lambda: 1, attempts=0)
    capped = []
    with pytest.raises(TransientError):
        retry_call(lambda: (_ for _ in ()).throw(TransientError()), attempts=6, base_delay=4, max_delay=8,
                   sleep=capped.append, rand=lambda: 1.0)
    assert capped == [4, 8, 8, 8, 8]


def _ghl(handler):
    return GoHighLevelCRM("tok", "loc_1", "pipe_1", client=httpx.Client(transport=httpx.MockTransport(handler)))


def test_ghl_requests():
    seen = []

    def handler(request):
        seen.append((request.method, request.url.path, request.headers["version"], json.loads(request.content)))
        if request.url.path == "/contacts/upsert":
            return httpx.Response(200, json={"contact": {"id": "ct_1"}})
        if request.url.path == "/opportunities/":
            return httpx.Response(201, json={"opportunity": {"id": "op_1"}})
        return httpx.Response(201, content=b"")

    crm = _ghl(handler)
    assert crm.upsert_contact(Contact("+13035550123", "Dana Cole", "d@example.com")) == "ct_1"
    crm.add_tags("ct_1", ["lead-hot"])
    crm.add_note("ct_1", "summary")
    assert crm.create_opportunity("ct_1", "Brakes - Dana", 380, "stage_9") == "op_1"
    assert crm.upsert_contact(Contact("+13035550124")) == "ct_1"
    upsert = seen[0][3]
    assert upsert["locationId"] == "loc_1" and upsert["firstName"] == "Dana" and upsert["lastName"] == "Cole"
    assert seen[0][2] == "2021-07-28"
    assert seen[1][1] == "/contacts/ct_1/tags" and seen[2][3] == {"body": "summary"}
    opp = seen[3][3]
    assert opp["pipelineId"] == "pipe_1" and opp["pipelineStageId"] == "stage_9" and opp["monetaryValue"] == 380
    assert "name" not in seen[4][3]


def test_ghl_error_mapping():
    with pytest.raises(TransientError):
        _ghl(lambda r: httpx.Response(429)).add_note("c", "x")
    with pytest.raises(TransientError):
        _ghl(lambda r: httpx.Response(502)).add_note("c", "x")
    with pytest.raises(PermanentError, match="401"):
        _ghl(lambda r: httpx.Response(401, text="Invalid JWT")).add_note("c", "x")

    def down(request):
        raise httpx.ConnectTimeout("t")
    with pytest.raises(TransientError):
        _ghl(down).add_note("c", "x")


def test_permanent_crm_error_is_not_retried(business):
    db = Database(":memory:")
    crm = InMemoryCRM(fail_permanently=True)
    sleeps = []
    proc = CallProcessor(db, business, crm, sleep=sleeps.append)
    out = proc.finish_call("p1", "test", "+13035550123", "User: I need an oil change today", 70)
    assert out["crm_synced"] is False and sleeps == [] and crm.calls == 1
    assert "PermanentError" in db.outbox()[0]["last_error"]
    assert proc.sync("missing") is False


def test_partial_failure_resumes_without_duplicates(business):
    db = Database(":memory:")
    crm = InMemoryCRM()
    proc = CallProcessor(db, business, crm, sleep=lambda s: None, attempts=1)
    original = crm.add_note
    crm.add_note = lambda *a: (_ for _ in ()).throw(TransientError("503"))
    assert proc.finish_call("p2", "test", "+13035550123", "User: brakes", 30)["crm_synced"] is False
    assert db.get_call("p2")["crm_steps"] == ["contact", "tags"]
    crm.add_note = original
    assert proc.retry_outbox() == {"synced": 1, "failed": 0}
    assert len(crm.contacts) == 1 and len(next(iter(crm.notes.values()))) == 1


def test_in_memory_crm_upsert_matches_phone():
    crm = InMemoryCRM()
    a = crm.upsert_contact(Contact("+1", "A"))
    assert crm.upsert_contact(Contact("+1", None)) == a and crm.contacts[a]["name"] == "A"
    crm.add_tags(a, ["x", "x", "y"])
    assert crm.contacts[a]["tags"] == ["x", "y"]


def test_settings_and_factories(tmp_path):
    s = Settings.from_env({"CRM_PROVIDER": "GHL", "GHL_TOKEN": "t", "SUMMARIZER": "openai", "CRM_MAX_ATTEMPTS": "2"})
    assert s.crm_provider == "ghl" and s.crm_max_attempts == 2
    assert isinstance(build_crm(s), GoHighLevelCRM) and isinstance(build_summarizer(s), OpenAICompatibleSummarizer)
    d = Settings.from_env({})
    assert isinstance(build_crm(d), InMemoryCRM) and isinstance(build_summarizer(d), RuleBasedSummarizer)


def test_duration_helper():
    assert _duration(1000, 61000) == 60
    assert _duration("2026-12-21T10:00:00Z", "2026-12-21T10:01:30Z") == 90
    assert _duration(None, None) is None and _duration("x", "y") is None


def test_logging():
    import logging
    import sys
    configure("DEBUG").info("evt", extra={"phone": mask("+13035550123")})
    rec = logging.LogRecord("receptionist", logging.ERROR, "", 0, "boom", (), None)
    try:
        raise RuntimeError("x")
    except RuntimeError:
        rec.exc_info = sys.exc_info()
    assert '"error"' in JsonFormatter().format(rec) and mask("12") == "***" and mask(None) == "***"
