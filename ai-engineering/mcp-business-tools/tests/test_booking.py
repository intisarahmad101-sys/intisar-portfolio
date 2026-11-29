from datetime import datetime

import pytest

from business_mcp.booking import BookingError, BookingService, normalise_phone

NOW = datetime(2026, 12, 1, 7, 0)  # a Tuesday morning


@pytest.fixture
def svc():
    return BookingService(now=lambda: NOW)


def test_phone_normalisation():
    assert normalise_phone("(555) 201-4433") == "+15552014433"
    with pytest.raises(BookingError, match="10-digit"):
        normalise_phone("12345")


def test_full_day_has_slots_and_sunday_closed(svc):
    slots = svc.availability("2026-12-01", "ac-repair")
    assert slots[0]["start"] == "2026-12-01T08:00" and slots[-1]["end"] == "2026-12-01T18:00"
    assert svc.availability("2026-12-06", "ac-repair") == []


def test_booking_blocks_overlapping_slots(svc):
    b = svc.book("Dana", "555-201-4433", "ac-repair", "2026-12-01T10:00")
    assert b["end"] == "2026-12-01T12:00" and b["price_usd"] == 89
    starts = {s["start"] for s in svc.availability("2026-12-01", "furnace-tuneup")}
    assert "2026-12-01T10:30" not in starts and "2026-12-01T12:00" in starts
    with pytest.raises(BookingError, match="Nearest free starts"):
        svc.book("Eli", "555-201-9999", "estimate", "2026-12-01T11:00")


def test_cancel_frees_the_slot_and_checks_phone(svc):
    b = svc.book("Dana", "5552014433", "estimate", "2026-12-01T09:00")
    with pytest.raises(BookingError):
        svc.cancel(b["booking_id"], "555-000-0000")
    assert svc.cancel(b["booking_id"], "555 201 4433")["status"] == "cancelled"
    assert "2026-12-01T09:00" in {s["start"] for s in svc.availability("2026-12-01", "estimate")}


def test_customer_history(svc):
    svc.book("Dana", "5552014433", "estimate", "2026-12-01T09:00")
    c = svc.customer("555-201-4433")
    assert c["found"] and c["name"] == "Dana" and len(c["bookings"]) == 1
    assert svc.customer("555-111-2222")["found"] is False


def test_unknown_service_lists_options(svc):
    with pytest.raises(BookingError, match="ac-repair"):
        svc.availability("2026-12-01", "pool-cleaning")
