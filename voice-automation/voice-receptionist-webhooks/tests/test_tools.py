from datetime import datetime

import pytest

from app.db import SlotTaken
from app.scheduling import InvalidSlot, ordinal, spoken_time
from app.tools import CallContext, normalize_phone
from tests.conftest import CALLER, TZ

CTX = CallContext("call_1", "test", CALLER)


def test_check_availability_today_skips_past_slots(tools):
    r = tools.execute("check_availability", {"date": "today"}, CTX)
    assert r["ok"] and r["date"] == "2026-12-21"
    assert r["slots"][0]["spoken"] == "11 AM"
    assert r["message"] == "On Monday, December 21st I have 11 AM, 12 PM or 1 PM. Which works best?"


def test_check_availability_afternoon_and_weekday(tools):
    r = tools.execute("check_availability", {"date": "wednesday", "part_of_day": "afternoon"}, CTX)
    assert r["date"] == "2026-12-23" and all(s["spoken"].endswith("PM") for s in r["slots"])


def test_check_availability_closed_day_rolls_forward(tools):
    r = tools.execute("check_availability", {"date": "2026-12-25"}, CTX)  # Christmas
    assert r["date"] == "2026-12-26" and r["message"].startswith("We're fully booked or closed on Friday, December 25th.")


def test_check_availability_past_date_and_json_string_args(tools):
    r = tools.execute("check_availability", '{"date": "2020-01-01"}', CTX)
    assert r["date"] == "2026-12-21"


def test_book_appointment_uses_caller_id_and_service_alias(tools, db):
    r = tools.execute("book_appointment", {"name": "Dana Cole", "start": "2026-12-22T09:00", "service": "brakes"}, CTX)
    assert r["ok"] and r["service"] == "Brake service" and r["reference"].startswith("LA-")
    assert r["message"] == "You're booked for Brake service on Tuesday, December 22nd at 9 AM. We'll see you then, Dana."
    assert db.events("call_1")[0]["tool"] == "book_appointment"


def test_book_appointment_is_idempotent_per_tool_call(tools, db):
    args = {"name": "Dana", "start": "2026-12-22T10:00"}
    first = tools.execute("book_appointment", args, CTX, tool_call_id="tc_9")
    again = tools.execute("book_appointment", args, CTX, tool_call_id="tc_9")
    assert first == again and first["ok"]
    assert len(db.events("call_1")) == 1


def test_book_appointment_slot_taken_and_invalid(tools):
    tools.execute("book_appointment", {"name": "A", "start": "2026-12-22T11:00"}, CallContext("c2", "t", "+13035550999"))
    taken = tools.execute("book_appointment", {"name": "B", "start": "2026-12-22T11:00"}, CTX)
    assert taken["error"] == "slot_taken"
    assert tools.execute("book_appointment", {"name": "B", "start": "2026-12-22T11:30"}, CTX)["error"] == "invalid_slot"
    assert tools.execute("book_appointment", {"name": "B", "start": "2026-12-21T09:00"}, CTX)["error"] == "invalid_slot"
    assert tools.execute("book_appointment", {"name": "B", "start": "next week"}, CTX)["error"] == "invalid_slot"
    assert tools.execute("book_appointment", {"name": "B", "start": "2027-06-01T09:00"}, CTX)["error"] == "invalid_slot"


def test_book_appointment_with_utc_offset(tools):
    r = tools.execute("book_appointment", {"name": "Z", "start": "2026-12-22T16:00:00Z"}, CTX)  # 9 AM Denver
    assert r["ok"] and r["start"].startswith("2026-12-22T09:00")


def test_book_appointment_needs_a_phone(tools):
    r = tools.execute("book_appointment", {"name": "Anon", "start": "2026-12-22T09:00"}, CallContext("c3", "t", None))
    assert r["error"] == "missing_phone"


def test_take_message(tools, db):
    r = tools.execute("take_message", {"message": "Call me about my invoice", "urgency": "high", "name": "Lee"}, CTX)
    assert r["ok"] and "as soon as possible" in r["message"]
    [msg] = db.list_messages()
    assert msg["phone"] == CALLER and msg["urgency"] == "high"
    assert tools.execute("take_message", {"message": "x"}, CallContext("c4", "t", None))["error"] == "missing_phone"
    assert len(db.list_messages(None)) == 1


def test_transfer_open_closed_and_always_available(tools, clock_now):
    r = tools.execute("transfer", {"department": "Parts"}, CTX)
    assert r["action"] == "transfer" and r["destination"] == "+13035550141"
    clock_now["now"] = datetime(2026, 12, 21, 19, 0, tzinfo=TZ)
    closed = tools.execute("transfer", {"department": "billing"}, CTX)
    assert closed["action"] == "take_message" and "back Tuesday, December 22nd at 8 AM" in closed["message"]
    assert tools.execute("transfer", {"department": "towing"}, CTX)["action"] == "transfer"
    unknown = tools.execute("transfer", {"department": "marketing"}, CTX)
    assert unknown["department"] == "service_desk"


def test_transfer_without_departments(db, scheduler):
    from dataclasses import replace
    from app.tools import ToolExecutor
    biz = replace(scheduler.biz, departments={})
    r = ToolExecutor(db, biz, scheduler).execute("transfer", {}, CTX)
    assert r["ok"] is False and r["action"] == "take_message"


def test_validation_and_unknown_tool(tools):
    bad = tools.execute("book_appointment", {"start": "2026-12-22T09:00"}, CTX)
    assert bad["error"] == "invalid_arguments" and bad["fields"] == ["name"]
    assert tools.execute("launch_rocket", {}, CTX)["error"] == "unknown_tool"
    assert tools.execute("check_availability", "not json", CTX)["ok"] is True  # junk args ignored safely
    assert tools.execute("check_availability", None, CTX)["ok"] is True


def test_tool_schemas(tools):
    names = [s["function"]["name"] for s in tools.schemas()]
    assert names == ["check_availability", "book_appointment", "take_message", "transfer"]


@pytest.mark.parametrize("raw,expected", [
    ("(303) 555-0123", "+13035550123"),
    ("1-303-555-0123", "+13035550123"),
    ("+44 20 7946 0958", "+442079460958"),
    ("+12", None),
    ("12345", None),
    ("", None),
    (None, None),
])
def test_normalize_phone(raw, expected):
    assert normalize_phone(raw) == expected


def test_normalize_phone_other_country():
    assert normalize_phone("3001234567", country_code="92") == "+3001234567"


def test_scheduler_helpers(scheduler, db):
    assert ordinal(1) == "1st" and ordinal(12) == "12th" and ordinal(23) == "23rd" and ordinal(22) == "22nd"
    assert spoken_time(datetime(2026, 1, 1, 12, 30)) == "12:30 PM"
    assert scheduler.parse_day(None) is None and scheduler.parse_day("soon") is None
    assert scheduler.parse_day("tomorrow").isoformat() == "2026-12-22"
    assert scheduler.free_slots(scheduler.parse_day("2026-12-27")) == []  # Sunday
    with pytest.raises(InvalidSlot):
        scheduler.parse_start("garbage")
    start = scheduler.parse_start("2026-12-22T09:00")
    scheduler.book(None, "A", "+1", "x", start, None)
    with pytest.raises(SlotTaken):
        scheduler.book(None, "B", "+2", "x", start, None)
    with pytest.raises(ValueError):
        db.insert_appointment(None, "A", "+1", "x", datetime(2026, 12, 22, 9), datetime(2026, 12, 22, 10), None)


def test_no_availability_and_no_opening(db, business):
    from dataclasses import replace
    from app.scheduling import Scheduler
    from app.tools import ToolExecutor
    from tests.conftest import NOW
    closed = replace(business, open_weekdays=())
    s = Scheduler(db, closed, lambda: NOW)
    assert s.next_opening() is None and s.next_available(NOW.date()) == (None, [])
    t = ToolExecutor(db, closed, s)
    assert t.execute("check_availability", {}, CTX)["slots"] == []
    msg = t.execute("transfer", {"department": "billing"}, CTX)["message"]
    assert msg == "Our billing is offline right now. Can I take a message for them?"
    odd = replace(business, open_hour=8, close_hour=9, slot_minutes=90)
    assert Scheduler(db, odd, lambda: NOW).free_slots(NOW.date().replace(day=22)) == []
