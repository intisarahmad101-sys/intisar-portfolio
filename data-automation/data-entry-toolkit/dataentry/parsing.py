"""Value parsers shared by the jobs: dates, money/numbers, booleans and text casing."""

from __future__ import annotations

import re
from datetime import date, datetime

MONTHS = {
    m: i
    for i, names in enumerate(
        [
            ("jan", "january"),
            ("feb", "february"),
            ("mar", "march"),
            ("apr", "april"),
            ("may",),
            ("jun", "june"),
            ("jul", "july"),
            ("aug", "august"),
            ("sep", "sept", "september"),
            ("oct", "october"),
            ("nov", "november"),
            ("dec", "december"),
        ],
        start=1,
    )
    for m in names
}

_ISO = re.compile(r"\b(\d{4})-(\d{1,2})-(\d{1,2})\b")
_NUMERIC = re.compile(r"\b(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})\b")
_DAY_MON = re.compile(r"\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})\b")
_MON_DAY = re.compile(r"\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b")


class DateResult:
    """A parsed date plus whether the day/month order had to be assumed."""

    __slots__ = ("value", "ambiguous")

    def __init__(self, value: date | None, ambiguous: bool = False):
        self.value = value
        self.ambiguous = ambiguous

    def __bool__(self) -> bool:
        return self.value is not None


def _safe(y: int, m: int, d: int) -> date | None:
    try:
        return date(y, m, d)
    except ValueError:
        return None


def parse_date(text: str | date | None, day_first: bool = False) -> DateResult:
    """Find and parse the first date in ``text``.

    Handles ISO (2026-02-07), numeric (03/14/2026, 14.03.2026), "7 Jan 2026" and
    "January 21, 2026". For numeric dates where both parts are 12 or less the order is
    taken from ``day_first`` and the result is marked ambiguous so it can be reviewed.
    """
    if text is None:
        return DateResult(None)
    if isinstance(text, datetime):
        return DateResult(text.date())
    if isinstance(text, date):
        return DateResult(text)
    s = str(text).strip()
    if not s:
        return DateResult(None)
    if m := _ISO.search(s):
        return DateResult(_safe(int(m[1]), int(m[2]), int(m[3])))
    if m := _DAY_MON.search(s):
        month = MONTHS.get(m[2].lower())
        if month:
            return DateResult(_safe(int(m[3]), month, int(m[1])))
    if m := _MON_DAY.search(s):
        month = MONTHS.get(m[1].lower())
        if month:
            return DateResult(_safe(int(m[3]), month, int(m[2])))
    if m := _NUMERIC.search(s):
        a, b, y = int(m[1]), int(m[2]), int(m[3])
        if y < 100:
            y += 2000
        if a > 12 and b <= 12:
            return DateResult(_safe(y, b, a))
        if b > 12 and a <= 12:
            return DateResult(_safe(y, a, b))
        if a <= 12 and b <= 12:
            ambiguous = a != b
            return DateResult(_safe(y, b, a) if day_first else _safe(y, a, b), ambiguous)
    return DateResult(None)


_MONEY = re.compile(r"-?\(?[$£€]?\s*-?\d[\d,]*(?:\.\d+)?\)?")


def parse_number(text: object) -> float | None:
    """Parse '1,250.00', '$42.50', '(12.00)', '£1 200', '19.99 USD' into a float."""
    if text is None:
        return None
    if isinstance(text, bool):
        return None
    if isinstance(text, int | float):
        return float(text)
    s = str(text).strip().replace("\u00a0", " ")
    if not s:
        return None
    s = re.sub(r"(?<=\d)\s(?=\d{3}\b)", "", s)
    m = _MONEY.search(s)
    if not m:
        return None
    raw = m.group(0)
    negative = raw.startswith("-") or ("(" in raw and ")" in raw)
    digits = re.sub(r"[^\d.]", "", raw)
    if not digits or digits == ".":
        return None
    value = float(digits)
    return -value if negative else value


_TRUE = {"y", "yes", "true", "1", "x", "opted in", "opt in", "subscribed", "on"}
_FALSE = {"n", "no", "false", "0", "", "opted out", "opt out", "unsubscribed", "off", "-"}


def parse_bool(text: object) -> bool | None:
    if isinstance(text, bool):
        return text
    if text is None:
        return False
    s = str(text).strip().lower()
    if s in _TRUE:
        return True
    if s in _FALSE:
        return False
    return None


_PARTICLES = {"van", "von", "der", "den", "de", "da", "del", "di", "la", "le", "bin", "al"}


def _cap_word(word: str) -> str:
    if not word:
        return word
    if "-" in word:
        return "-".join(_cap_word(w) for w in word.split("-"))
    if "'" in word and len(word) > 2:
        head, _, tail = word.partition("'")
        return _cap_word(head) + "'" + _cap_word(tail)
    w = word.lower()
    if w.startswith("mc") and len(w) > 3:
        return "Mc" + w[2].upper() + w[3:]
    return w[0].upper() + w[1:]


def smart_title(text: str | None, surname: bool = False) -> str:
    """Title-case a person or place name, keeping O'Brien, McKenzie, Smith-Jones, van der Berg.

    With ``surname=True`` a leading particle stays lower case ("van der Berg"), as long as
    more words follow it.
    """
    if not text:
        return ""
    words = re.sub(r"\s+", " ", str(text).strip()).split(" ")
    out = []
    for i, w in enumerate(words):
        is_particle = w.lower() in _PARTICLES and i < len(words) - 1
        if is_particle and (i > 0 or surname):
            out.append(w.lower())
        else:
            out.append(_cap_word(w))
    return " ".join(out)


def collapse_spaces(text: object) -> str:
    if text is None:
        return ""
    return re.sub(r"\s+", " ", str(text)).strip()
