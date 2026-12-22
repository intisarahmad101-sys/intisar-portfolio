import json

import httpx

from app.analysis import (CallAnalysis, LeadScore, OpenAICompatibleSummarizer, RuleBasedSummarizer, analyse,
                          caller_lines, detect_service, outcome_sentence, score_lead)

BOOKED_TRANSCRIPT = """AI: Thanks for calling Lakeside Auto Repair, how can I help?
User: Hi, my brakes are squealing and I need them looked at as soon as possible.
AI: I can check availability. What day works?
User: Tomorrow morning please. How much does a brake job cost?
AI: You're booked for Brake service tomorrow at 9 AM.
User: Great, thanks."""


def ev(tool, args, result):
    return {"tool": tool, "args": args, "result": result}


BOOKED_EVENTS = [
    ev("check_availability", {"date": "tomorrow"}, {"ok": True}),
    ev("book_appointment", {"name": "Dana Cole", "start": "2026-12-22T09:00"},
       {"ok": True, "reference": "LA-ABC123", "start": "2026-12-22T09:00:00-07:00", "service": "Brake service"}),
]


def test_caller_lines_and_service_detection(business):
    lines = caller_lines(BOOKED_TRANSCRIPT + "\nno colon here\nCaller: ok")
    assert lines[0].startswith("Hi, my brakes") and lines[-1] == "ok"
    assert detect_service(business, "my a/c is not cooling") == "AC recharge"
    assert detect_service(business, "my tacos") is None  # 'ac' inside a word doesn't count


def test_booked_call_is_hot(business):
    a = analyse(business, BOOKED_TRANSCRIPT, BOOKED_EVENTS)
    assert a.outcome == "booked" and a.caller_name == "Dana Cole" and a.estimated_value == 380
    s = score_lead(a, BOOKED_TRANSCRIPT, 95, has_phone=True)
    assert s.grade == "hot" and s.score == 90
    assert any("Booked an appointment (+45)" == r for r in s.reasons)
    summary = RuleBasedSummarizer().summarize(BOOKED_TRANSCRIPT, a, s)
    assert summary.startswith("Dana Cole called about brake service. Booked Brake service for Tue 22 Dec 2026, 09:00 AM")


def test_failed_tool_results_are_ignored(business):
    events = [ev("book_appointment", {"name": "X"}, {"ok": False, "error": "slot_taken"})]
    assert analyse(business, "User: I want to book an oil change please", events).outcome == "info_only"


def test_message_and_transfer_outcomes(business):
    msg = analyse(business, "User: please have someone call me back about my car",
                  [ev("take_message", {"message": "x", "urgency": "high"}, {"ok": True})])
    assert msg.outcome == "message_taken" and msg.message_urgency == "high"
    s = score_lead(msg, "User: please call me back", 40, has_phone=True)
    assert "Left a high-urgency message (+18)" in s.reasons and s.grade == "cold"

    tr = analyse(business, "User: can I speak to the parts department",
                 [ev("transfer", {"department": "parts"}, {"ok": True, "action": "transfer", "department": "parts"}),
                  ev("take_message", {"message": "x"}, {"ok": True})])
    assert tr.outcome == "transferred" and outcome_sentence(tr) == "Transferred to parts."


def test_negative_short_and_abandoned_calls(business):
    a = analyse(business, "User: sorry wrong number", [])
    s = score_lead(a, "User: sorry wrong number", 8, has_phone=True)
    assert a.outcome == "abandoned" and s.score == 0 and s.grade == "cold"
    assert outcome_sentence(a) == "Caller hung up before saying what they needed."
    info = analyse(business, "User: what time do you close on saturdays and do you do tire rotation", [])
    assert info.outcome == "info_only" and info.service == "Tire replacement"
    assert score_lead(info, "", None, has_phone=False).grade == "cold"
    assert outcome_sentence(info) == "Caller asked questions; nothing was booked."
    assert outcome_sentence(CallAnalysis("message_taken", None, None, message_urgency="normal")).startswith("Left a normal")
    weird = CallAnalysis("booked", None, None, booked_start="soon", booked_reference="R")
    assert outcome_sentence(weird) == "Booked an appointment for soon (ref R)."


def test_rule_summary_without_caller_lines(business):
    a = analyse(business, "", [])
    text = RuleBasedSummarizer().summarize("", a, LeadScore(10, "cold"))
    assert text == "Caller called. Caller hung up before saying what they needed. Lead score 10 (cold)."


def _llm(handler):
    return OpenAICompatibleSummarizer("https://llm.test/v1", "sk", "m", client=httpx.Client(transport=httpx.MockTransport(handler)))


def test_llm_summarizer_and_fallback(business):
    a = analyse(business, BOOKED_TRANSCRIPT, BOOKED_EVENTS)
    s = LeadScore(90, "hot")
    seen = {}

    def ok(request):
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, json={"choices": [{"message": {"content": "Dana booked brakes for Tuesday."}}]})

    assert _llm(ok).summarize(BOOKED_TRANSCRIPT, a, s) == "Dana booked brakes for Tuesday. Lead score 90 (hot)."
    assert "LA-ABC123" in seen["body"]["messages"][0]["content"]
    assert _llm(lambda r: httpx.Response(500)).summarize(BOOKED_TRANSCRIPT, a, s).startswith("Dana Cole called")
    empty = lambda r: httpx.Response(200, json={"choices": [{"message": {"content": " "}}]})
    assert _llm(empty).summarize(BOOKED_TRANSCRIPT, a, s).startswith("Dana Cole called")
