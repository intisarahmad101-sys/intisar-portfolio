"""Deterministic extraction of dates, times, choices and yes/no from short chat messages."""

from __future__ import annotations

import re
from datetime import date, time, timedelta

WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
WEEKDAY_ABBR = {d[:3]: i for i, d in enumerate(WEEKDAYS)}
MONTHS = {m: i + 1 for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
)}

_YES = {"yes", "y", "yeah", "yep", "sure", "ok", "okay", "confirm", "correct", "please do", "go ahead"}
_NO = {"no", "n", "nope", "nah", "don't", "dont", "keep it", "never mind", "nevermind"}


def normalize(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip().lower())


def parse_date(text: str, today: date) -> date | None:
    t = normalize(text)
    if "day after tomorrow" in t:
        return today + timedelta(days=2)
    if re.search(r"\btomorrow\b|\btmrw\b|\btmr\b", t):
        return today + timedelta(days=1)
    if re.search(r"\btoday\b|\btonight\b", t):
        return today

    m = re.search(r"\b(\d{4})-(\d{1,2})-(\d{1,2})\b", t)
    if m:
        return _safe_date(int(m[1]), int(m[2]), int(m[3]))

    m = re.search(r"\b(\d{1,2})(?:st|nd|rd|th)?\s+(" + "|".join(MONTHS) + r")[a-z]*\b", t)
    if m:
        return _roll_year(today, MONTHS[m[2]], int(m[1]))
    m = re.search(r"\b(" + "|".join(MONTHS) + r")[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b", t)
    if m:
        return _roll_year(today, MONTHS[m[1]], int(m[2]))

    m = re.search(r"\b(\d{1,2})/(\d{1,2})\b", t)  # day/month, as written outside the US
    if m:
        return _roll_year(today, int(m[2]), int(m[1]))

    m = re.search(_WEEKDAY_RE, t)
    if m:
        # A weekday name means its next occurrence after today ("monday" said on a Monday = in 7 days).
        target = WEEKDAY_ABBR[m[1][:3]]
        delta = (target - today.weekday()) % 7 or 7
        return today + timedelta(days=delta)
    return None


_WEEKDAY_RE = r"\b(" + "|".join(
    WEEKDAYS + ["mon", "tue", "tues", "wed", "thu", "thur", "thurs", "fri", "sat", "sun"]
) + r")\b"


def _safe_date(y: int, mo: int, d: int) -> date | None:
    try:
        return date(y, mo, d)
    except ValueError:
        return None


def _roll_year(today: date, month: int, day: int) -> date | None:
    candidate = _safe_date(today.year, month, day)
    if candidate and candidate < today:
        candidate = _safe_date(today.year + 1, month, day)
    return candidate


def parse_time(text: str) -> time | None:
    t = normalize(text)
    if re.search(r"\bnoon\b|\bmidday\b", t):
        return time(12, 0)
    m = re.search(r"\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)", t)
    if m:
        hour, minute = int(m[1]), int(m[2] or 0)
        if not 1 <= hour <= 12 or minute > 59:
            return None
        pm = m[3].startswith("p")
        hour = (hour % 12) + (12 if pm else 0)
        return time(hour, minute)
    m = re.search(r"\b([01]?\d|2[0-3]):([0-5]\d)\b", t)
    if m:
        return time(int(m[1]), int(m[2]))
    m = re.search(r"\bat\s+(\d{1,2})\b", t)
    if m:
        hour = int(m[1])
        if 1 <= hour <= 7:  # "at 3" during office hours means 3 pm
            hour += 12
        if 0 <= hour <= 23:
            return time(hour, 0)
    return None


def parse_choice(text: str, count: int) -> int | None:
    """A bare option number ("2", "option 2", "#2") within 1..count, returned zero-based."""
    m = re.fullmatch(r"(?:option\s*|number\s*|#)?(\d{1,2})[.)]?", normalize(text))
    if m and 1 <= int(m[1]) <= count:
        return int(m[1]) - 1
    return None


def parse_yes_no(text: str) -> bool | None:
    t = normalize(text).strip(".! ")
    if t in _YES or t.startswith("yes"):
        return True
    if t in _NO or t.startswith("no "):
        return False
    return None
