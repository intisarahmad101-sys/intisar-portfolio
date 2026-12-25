from __future__ import annotations

from datetime import date

import pytest

from dataentry.parsing import collapse_spaces, parse_bool, parse_date, parse_number, smart_title


@pytest.mark.parametrize(
    ("text", "expected", "ambiguous"),
    [
        ("2026-02-07", date(2026, 2, 7), False),
        ("Date: 03/14/2026", date(2026, 3, 14), False),
        ("14.03.2026", date(2026, 3, 14), False),
        ("7 Jan 2026 10:42", date(2026, 1, 7), False),
        ("January 21, 2026", date(2026, 1, 21), False),
        ("Feb 5 2026", date(2026, 2, 5), False),
        ("03/04/2026", date(2026, 3, 4), True),
        ("02/02/2026", date(2026, 2, 2), False),
    ],
)
def test_parse_date_formats(text, expected, ambiguous):
    res = parse_date(text)
    assert res.value == expected
    assert res.ambiguous is ambiguous


def test_parse_date_day_first_changes_ambiguous_order():
    assert parse_date("03/04/2026", day_first=True).value == date(2026, 4, 3)


@pytest.mark.parametrize("text", ["2026-02-31", "not a date", "", None, "13/13/2026"])
def test_parse_date_rejects_impossible_or_missing(text):
    assert not parse_date(text)


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("$1,250.00", 1250.0),
        ("(12.50)", -12.5),
        ("£1 200", 1200.0),
        ("19.99 USD", 19.99),
        ("49", 49.0),
        ("forty-nine", None),
        ("", None),
        (None, None),
    ],
)
def test_parse_number(text, expected):
    assert parse_number(text) == expected


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Yes", True),
        ("y", True),
        ("1", True),
        ("opted in", True),
        ("No", False),
        ("", False),
        ("maybe", None),
    ],
)
def test_parse_bool(text, expected):
    assert parse_bool(text) is expected


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("JOHN CARTER", "John Carter"),
        ("sophie o'brien", "Sophie O'Brien"),
        ("liam mckenzie", "Liam McKenzie"),
        ("ryan murphy-hayes", "Ryan Murphy-Hayes"),
        ("emma VAN DER berg", "Emma van der Berg"),
    ],
)
def test_smart_title(text, expected):
    assert smart_title(text) == expected


def test_smart_title_surname_keeps_leading_particle_lower():
    assert smart_title("van der berg", surname=True) == "van der Berg"
    assert smart_title("van", surname=True) == "Van"


def test_collapse_spaces():
    assert collapse_spaces("  a \t b\n c ") == "a b c"
    assert collapse_spaces(None) == ""
