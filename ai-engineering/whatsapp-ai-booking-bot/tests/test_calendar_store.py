from datetime import date, datetime, timedelta

import pytest

from app.calendar import Calendar, InvalidSlot
from app.store import SlotTaken, Store
from tests.conftest import NOW, TZ


def test_free_slots_respect_hours_and_bookings(calendar):
    tue = date(2026, 12, 22)
    slots = calendar.free_slots(tue, NOW)
    assert len(slots) == 16 and slots[0].hour == 9 and slots[-1].strftime("%H:%M") == "16:30"
    calendar.book("1", "A", "Cleaning", slots[0], NOW)
    assert calendar.free_slots(tue, NOW)[0].strftime("%H:%M") == "09:30"


def test_closed_days(calendar):
    assert calendar.free_slots(date(2026, 12, 27), NOW) == []  # Sunday
    assert calendar.free_slots(date(2026, 12, 25), NOW) == []  # closed date from the knowledge base
    day, slots = calendar.next_available(NOW, from_day=date(2026, 12, 25))
    assert day == date(2026, 12, 26) and len(slots) == 5


def test_validate_rejects_bad_slots(calendar):
    with pytest.raises(InvalidSlot, match="passed"):
        calendar.validate(datetime(2026, 12, 21, 9, 0, tzinfo=TZ), NOW)
    with pytest.raises(InvalidSlot, match="closed"):
        calendar.validate(datetime(2026, 12, 27, 10, 0, tzinfo=TZ), NOW)
    with pytest.raises(InvalidSlot, match="slots"):
        calendar.validate(datetime(2026, 12, 22, 10, 10, tzinfo=TZ), NOW)
    with pytest.raises(InvalidSlot, match="days ahead"):
        calendar.validate(datetime(2027, 3, 1, 10, 0, tzinfo=TZ), NOW)


def test_database_prevents_double_booking(store):
    start = datetime(2026, 12, 22, 9, 0, tzinfo=TZ)
    first = store.book("1", "A", "Cleaning", start, start + timedelta(minutes=30))
    with pytest.raises(SlotTaken):
        store.book("2", "B", "Cleaning", start, start + timedelta(minutes=30))
    store.cancel(first.id)
    store.book("2", "B", "Cleaning", start, start + timedelta(minutes=30))  # freed by cancellation


def test_reschedule_into_taken_slot(store):
    a = datetime(2026, 12, 22, 9, 0, tzinfo=TZ)
    b = a + timedelta(minutes=30)
    store.book("1", "A", "Cleaning", a, b)
    second = store.book("2", "B", "Cleaning", b, b + timedelta(minutes=30))
    with pytest.raises(SlotTaken):
        store.reschedule(second.id, a, b)


def test_store_rejects_naive_datetimes(store):
    with pytest.raises(ValueError):
        store.book("1", "A", "x", datetime(2026, 12, 22, 9), datetime(2026, 12, 22, 9, 30))


def test_idempotency_and_handoffs(store):
    assert store.mark_processed("m1", "1") is True
    assert store.mark_processed("m1", "1") is False
    h1 = store.open_handoff("1", "A", "help")
    assert store.open_handoff("1", "A", "again").id == h1.id  # one open handoff per chat
    assert store.resolve_handoff(h1.id).status == "resolved"
    assert store.list_handoffs("open") == [] and len(store.list_handoffs(None)) == 1
    with pytest.raises(KeyError):
        store.get_handoff(999)
    with pytest.raises(KeyError):
        store.get_appointment(999)


def test_calendar_rejects_bad_hours(store):
    with pytest.raises(ValueError):
        Calendar(store, "UTC", 18, 9, 30, range(7))


def test_horizon_limits_next_available(store):
    cal = Calendar(store, "UTC", 9, 10, 60, [], horizon_days=3)
    assert cal.next_available(NOW) == (None, [])
