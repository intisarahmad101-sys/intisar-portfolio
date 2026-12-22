from datetime import datetime

from tests.conftest import TZ

WA, OTHER = "15125550111", "15125550122"


def say(assistant, text, wa=WA, name="Dana Cole"):
    return assistant.handle(wa, name, text).text


def test_greeting_uses_profile_name(assistant):
    reply = say(assistant, "Hello")
    assert reply.startswith("Hi Dana!") and "Bright Smile Dental" in reply and "*book*" in reply


def test_faq_answers_from_knowledge_base(assistant):
    assert "Monday to Saturday" in say(assistant, "what are your opening hours?")
    assert "PPO" in say(assistant, "Do you take insurance")
    assert "$90" in say(assistant, "how much is a cleaning, what does it cost")


def test_unknown_question_falls_back_to_menu(assistant):
    reply = say(assistant, "Can you recommend a good pizza place?")
    assert "don't have an answer" in reply and "*human*" in reply


def test_book_by_choosing_an_offered_slot(assistant, store):
    offer = say(assistant, "I'd like to book a cleaning tomorrow")
    assert "Tuesday 22 December" in offer and "1. 9:00 AM" in offer and "*Cleaning*" in offer
    done = say(assistant, "2")
    assert "You're booked!" in done and "Tue 22 Dec, 9:30 AM" in done and "Reference: BK-" in done
    [appt] = store.upcoming_for(WA, datetime(2026, 12, 21, tzinfo=TZ))
    assert appt.service == "Cleaning" and appt.name == "Dana Cole"
    assert store.get_conversation(WA).state == "idle"


def test_book_directly_with_date_and_time(assistant):
    reply = say(assistant, "book whitening tomorrow at 3pm")
    assert "You're booked!" in reply and "*Whitening*" in reply and "3:00 PM" in reply


def test_today_only_offers_future_slots(assistant):
    reply = say(assistant, "any appointment available today?")
    assert "Monday 21 December" in reply and "1. 10:30 AM" in reply


def test_closed_day_moves_to_next_open_day(assistant):
    reply = say(assistant, "book a checkup on friday at 10am")  # Christmas Day, closed
    assert "closed" in reply and "Saturday 26 December" in reply


def test_taken_time_is_refused_and_alternatives_offered(assistant):
    say(assistant, "book tomorrow at 3pm", wa=OTHER, name="Sam")
    reply = say(assistant, "book tomorrow at 3pm")
    assert "already taken" in reply and "3:00 PM" not in reply.split("Free times")[1]


def test_slot_taken_between_offer_and_choice(assistant, calendar):
    say(assistant, "book tomorrow")
    calendar.book(OTHER, "Sam", "Check-up", datetime(2026, 12, 22, 9, 0, tzinfo=TZ),
                  datetime(2026, 12, 21, 10, 5, tzinfo=TZ))
    reply = say(assistant, "1")
    assert reply.startswith("Sorry, that slot was just taken.") and "9:00 AM" not in reply


def test_choosing_by_time_and_unavailable_time(assistant):
    say(assistant, "book an appointment on thursday")
    assert "isn't free" in say(assistant, "7pm")
    assert "Thu 24 Dec, 11:00 AM" in say(assistant, "11:00")


def test_naming_another_day_while_choosing(assistant):
    say(assistant, "book tomorrow")
    reply = say(assistant, "what about saturday?")
    assert "Saturday 26 December" in reply


def test_abort_while_choosing(assistant, store):
    say(assistant, "book tomorrow")
    assert "stopped" in say(assistant, "never mind")
    assert store.get_conversation(WA).state == "idle"


def test_reschedule_without_appointment(assistant):
    assert "couldn't find an upcoming appointment" in say(assistant, "I need to reschedule my appointment")


def test_reschedule_flow(assistant, store):
    say(assistant, "book a filling tomorrow at 10am")
    offer = say(assistant, "can I move my appointment to thursday")
    assert "Your Filling is on Tue 22 Dec, 10:00 AM" in offer and "Thursday 24 December" in offer
    done = say(assistant, "1")
    assert "now on *Thu 24 Dec, 9:00 AM*" in done
    [appt] = store.upcoming_for(WA, datetime(2026, 12, 21, tzinfo=TZ))
    assert appt.start.astimezone(TZ).day == 24


def test_reschedule_directly(assistant):
    say(assistant, "book tomorrow at 10am")
    assert "now on *Thu 24 Dec, 2:00 PM*" in say(assistant, "reschedule it to thursday at 2pm")


def test_cancel_requires_confirmation(assistant, store):
    say(assistant, "book tomorrow at 11am")
    assert "Reply *yes* or *no*" in say(assistant, "please cancel my appointment")
    assert "stays as it is" in say(assistant, "no")
    say(assistant, "cancel")
    assert "is cancelled" in say(assistant, "yes")
    assert store.upcoming_for(WA, datetime(2026, 12, 21, tzinfo=TZ)) == []


def test_cancel_without_appointment(assistant):
    assert "don't have an upcoming appointment" in say(assistant, "cancel")


def test_list_appointments(assistant):
    assert "don't have any upcoming" in say(assistant, "when is my appointment?")
    say(assistant, "book a cleaning tomorrow at 9am")
    assert "• Cleaning, Tue 22 Dec, 9:00 AM" in say(assistant, "when is my appointment?")


def test_human_handoff_silences_bot(assistant, store):
    reply = assistant.handle(WA, "Dana", "I want to talk to a real person")
    assert reply.handoff_id and "passed your chat to our team" in reply.text
    assert assistant.handle(WA, "Dana", "hello?").text is None
    [handoff] = store.list_handoffs()
    assert handoff.wa_id == WA and handoff.status == "open"
    store.resolve_handoff(handoff.id)
    assert "Hi Dana" in say(assistant, "hi", name="Dana")


def test_thanks(assistant):
    assert "You're welcome" in say(assistant, "thanks!")


def test_transcript_is_recorded(assistant, store):
    say(assistant, "hi")
    log = store.transcript(WA)
    assert [m["direction"] for m in log] == ["in", "out"]
