from datetime import date, time

import pytest

from app.parsing import parse_choice, parse_date, parse_time, parse_yes_no

MON = date(2026, 12, 21)


@pytest.mark.parametrize("text,expected", [
    ("today please", MON),
    ("tomorrow", date(2026, 12, 22)),
    ("day after tomorrow", date(2026, 12, 23)),
    ("on thursday", date(2026, 12, 24)),
    ("monday", date(2026, 12, 28)),
    ("next sat", date(2026, 12, 26)),
    ("2027-01-05", date(2027, 1, 5)),
    ("30 dec", date(2026, 12, 30)),
    ("January 4th", date(2027, 1, 4)),
    ("5 jan", date(2027, 1, 5)),
    ("29/12", date(2026, 12, 29)),
    ("2026-02-30", None),
    ("I'm satisfied", None),
    ("hello", None),
])
def test_parse_date(text, expected):
    assert parse_date(text, MON) == expected


@pytest.mark.parametrize("text,expected", [
    ("3pm", time(15, 0)),
    ("at 10:30 am", time(10, 30)),
    ("12 pm", time(12, 0)),
    ("12am", time(0, 0)),
    ("14:45", time(14, 45)),
    ("at 3", time(15, 0)),
    ("at 11", time(11, 0)),
    ("noon", time(12, 0)),
    ("13pm", None),
    ("nothing here", None),
])
def test_parse_time(text, expected):
    assert parse_time(text) == expected


def test_parse_choice():
    assert parse_choice("2", 3) == 1
    assert parse_choice("option 3", 3) == 2
    assert parse_choice("#1.", 3) == 0
    assert parse_choice("4", 3) is None
    assert parse_choice("2 people", 3) is None


def test_parse_yes_no():
    assert parse_yes_no("Yes please") is True
    assert parse_yes_no("ok") is True
    assert parse_yes_no("nope") is False
    assert parse_yes_no("no thanks") is False
    assert parse_yes_no("maybe") is None
