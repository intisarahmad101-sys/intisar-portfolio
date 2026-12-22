import json
from datetime import date, time

import httpx
import pytest

from app.knowledge import FAQ
from app.llm import OpenAICompatibleProvider, RuleBasedProvider, build_provider

MON = date(2026, 12, 21)


def provider(kb, handler):
    client = httpx.Client(transport=httpx.MockTransport(handler))
    return OpenAICompatibleProvider(kb, "https://llm.test/v1/", "sk-test", "test-model", client=client)


def completion(content):
    return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})


def test_interpret_uses_model_json(kb):
    seen = {}

    def handler(request):
        seen["url"] = str(request.url)
        seen["auth"] = request.headers["authorization"]
        seen["body"] = json.loads(request.content)
        return completion(json.dumps({"intent": "book", "date": "2026-12-23", "time": "14:30", "service": "Cleaning"}))

    result = provider(kb, handler).interpret("could I get my teeth cleaned wednesday afternoon, 2:30?", MON)
    assert (result.intent, result.date, result.time, result.service) == ("book", date(2026, 12, 23), time(14, 30), "Cleaning")
    assert seen["url"] == "https://llm.test/v1/chat/completions" and seen["auth"] == "Bearer sk-test"
    assert seen["body"]["response_format"] == {"type": "json_object"} and seen["body"]["temperature"] == 0


def test_interpret_drops_unknown_service(kb):
    p = provider(kb, lambda r: completion('{"intent": "book", "service": "Brain surgery"}'))
    assert p.interpret("book", MON).service is None


@pytest.mark.parametrize("handler", [
    lambda r: completion("not json"),
    lambda r: completion('{"intent": "order_pizza"}'),
    lambda r: httpx.Response(503, text="overloaded"),
])
def test_interpret_falls_back_to_rules(kb, handler):
    result = provider(kb, handler).interpret("book a cleaning tomorrow", MON)
    assert result.intent == "book" and result.service == "Cleaning" and result.date == date(2026, 12, 22)


def test_interpret_falls_back_on_network_error(kb):
    def handler(request):
        raise httpx.ConnectError("down")
    assert provider(kb, handler).interpret("talk to a human", MON).intent == "human"


def test_answer_is_grounded(kb):
    passages = [FAQ("Do you accept insurance?", "Yes, most PPO plans.")]
    calls = []

    def handler(request):
        calls.append(json.loads(request.content))
        return completion("Yes, we accept most PPO plans.")

    p = provider(kb, handler)
    assert p.answer("insurance?", passages, "Clinic") == "Yes, we accept most PPO plans."
    assert "most PPO plans" in calls[0]["messages"][0]["content"]
    assert p.answer("anything", [], "Clinic") is None and len(calls) == 1  # no passages, no model call


def test_answer_unknown_and_error(kb):
    passages = [FAQ("q", "the answer")]
    assert provider(kb, lambda r: completion("UNKNOWN")).answer("x", passages, "C") is None
    assert provider(kb, lambda r: httpx.Response(500)).answer("x", passages, "C") == "the answer"


def test_build_provider(kb):
    assert isinstance(build_provider("rules", kb), RuleBasedProvider)
    p = build_provider("openai", kb, base_url="http://localhost:11434/v1", api_key="", model="llama3.1")
    assert isinstance(p, OpenAICompatibleProvider) and p._headers == {}
    with pytest.raises(ValueError):
        build_provider("mystery", kb)


def test_end_to_end_with_model_provider(store, calendar, kb):
    from app.dialog import BookingAssistant
    from tests.conftest import NOW

    reply = json.dumps({"intent": "book", "date": "2026-12-22", "time": "11:00", "service": "Whitening"})
    p = provider(kb, lambda r: completion(reply))
    bot = BookingAssistant(store, calendar, kb, p, lambda: NOW)
    assert "*Whitening* on *Tue 22 Dec, 11:00 AM*" in bot.handle("1", "A", "whiten my teeth tmrw 11ish").text
