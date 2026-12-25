"""Job 4: map a client's export onto a target template and make it import-ready.

A YAML mapping file says, for every target column, which source column(s) feed it, what
type it is and whether it is required. Each row is converted and validated; rows with a
problem in a required field are held back, problems in optional fields leave the cell
blank and are reported as warnings. The result is a CSV that imports into Google Sheets
(or Excel, or a CRM) without surprises, plus an error report that says exactly which
row and column to fix.

Google Sheets details that are handled for you:

* dates are written as ISO ``YYYY-MM-DD`` so Sheets reads them as dates in any locale;
* booleans are ``TRUE``/``FALSE``;
* phone numbers are written in international format with spaces (``+1 206-555-0119``)
  because a bare ``+12065550119`` is turned into a number and loses its plus sign;
* text that starts with ``=``, ``+``, ``-`` or ``@`` is prefixed with an apostrophe so a
  cell can never run as a formula.
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import phonenumbers
import yaml

from .contacts import EMAIL_RE
from .parsing import collapse_spaces, parse_bool, parse_date, parse_number, smart_title
from .qa import QAReport
from .tableio import read_rows, write_csv

TYPES = {"text", "name", "email", "phone", "date", "number", "integer", "bool", "choice"}


class MappingError(ValueError):
    """The mapping file itself is wrong (unknown type, missing source, ...)."""


@dataclass
class ColumnRule:
    name: str
    sources: list[str] = field(default_factory=list)
    type: str = "text"
    required: bool = False
    choices: list[str] = field(default_factory=list)
    value: Any = None
    region: str = "US"
    min: float | None = None
    max: float | None = None


@dataclass
class Mapping:
    name: str
    columns: list[ColumnRule]
    day_first: bool = False

    @property
    def headers(self) -> list[str]:
        return [c.name for c in self.columns]


@dataclass
class Problem:
    row: int
    column: str
    value: str
    message: str
    severity: str  # "rejected" or "warning"


@dataclass
class ImportResult:
    headers: list[str]
    ready: list[list[Any]]
    ready_rows: list[int]
    rejected_rows: list[int]
    problems: list[Problem]
    rows_in: int
    missing_sources: list[str]
    fixed: int


def load_mapping(path: Path) -> Mapping:
    try:
        data = yaml.safe_load(Path(path).read_text(encoding="utf-8")) or {}
    except yaml.YAMLError as exc:
        raise MappingError(f"mapping file is not valid YAML: {exc}") from exc
    if not isinstance(data, dict) or not isinstance(data.get("columns"), list):
        raise MappingError("mapping needs a 'columns' list")
    cols = []
    for i, raw in enumerate(data["columns"], start=1):
        if not isinstance(raw, dict) or "name" not in raw:
            raise MappingError(f"column {i}: every column needs a 'name'")
        src = raw.get("source", [])
        sources = [src] if isinstance(src, str) else list(src)
        typ = str(raw.get("type", "text"))
        if typ not in TYPES:
            raise MappingError(f"column '{raw['name']}': unknown type '{typ}' (use one of {sorted(TYPES)})")
        if not sources and "value" not in raw:
            raise MappingError(f"column '{raw['name']}': needs a 'source' or a fixed 'value'")
        if typ == "choice" and not raw.get("choices"):
            raise MappingError(f"column '{raw['name']}': type 'choice' needs a 'choices' list")
        cols.append(
            ColumnRule(
                name=str(raw["name"]),
                sources=[str(s) for s in sources],
                type=typ,
                required=bool(raw.get("required")),
                choices=[str(c) for c in raw.get("choices", [])],
                value=raw.get("value"),
                region=str(raw.get("region", "US")),
                min=raw.get("min"),
                max=raw.get("max"),
            )
        )
    return Mapping(
        name=str(data.get("name", Path(path).stem)), columns=cols, day_first=bool(data.get("day_first"))
    )


def _guard_formula(text: str) -> str:
    return "'" + text if text[:1] in {"=", "+", "-", "@"} else text


def convert(rule: ColumnRule, raw: str, day_first: bool = False) -> tuple[Any, str | None, bool]:
    """Convert one cell. Returns (value, problem or None, changed)."""
    text = collapse_spaces(raw)
    if text == "":
        if rule.type == "bool":
            return False, None, False
        return None, ("required value is missing" if rule.required else None), False
    if rule.type in {"text", "name"}:
        value = smart_title(text) if rule.type == "name" and (text.islower() or text.isupper()) else text
        value = _guard_formula(value)
        return value, None, value != raw
    if rule.type == "email":
        value = text.lower()
        if not EMAIL_RE.match(value):
            return None, f"'{text}' is not a valid email address", False
        return value, None, value != raw
    if rule.type == "phone":
        try:
            num = phonenumbers.parse(text, rule.region)
        except phonenumbers.NumberParseException:
            return None, f"'{text}' is not a phone number", False
        if not phonenumbers.is_valid_number(num):
            return None, f"'{text}' is not a valid {rule.region} phone number", False
        value = phonenumbers.format_number(num, phonenumbers.PhoneNumberFormat.INTERNATIONAL)
        return value, None, value != raw
    if rule.type == "date":
        res = parse_date(text, day_first=day_first)
        if not res or res.value is None:
            return None, f"'{text}' is not a valid date", False
        iso = res.value.isoformat()
        if res.ambiguous:
            order = "DD/MM" if day_first else "MM/DD"
            return iso, f"'{text}' could be day/month or month/day; read as {order} ({iso})", True
        return iso, None, iso != raw
    if rule.type in {"number", "integer"}:
        num_value = parse_number(text)
        if num_value is None:
            return None, f"'{text}' is not a number", False
        if rule.min is not None and num_value < rule.min:
            return None, f"{num_value:g} is below the minimum {rule.min:g}", False
        if rule.max is not None and num_value > rule.max:
            return None, f"{num_value:g} is above the maximum {rule.max:g}", False
        out = str(int(round(num_value))) if rule.type == "integer" else f"{num_value:.2f}"
        return out, None, out != raw
    if rule.type == "bool":
        b = parse_bool(text)
        if b is None:
            return None, f"'{text}' is not yes/no", False
        flag = "TRUE" if b else "FALSE"
        return flag, None, flag != raw
    if rule.type == "choice":
        for choice in rule.choices:
            if choice.lower() == text.lower():
                return choice, None, choice != raw
        return None, f"'{text}' is not one of: {', '.join(rule.choices)}", False
    raise MappingError(f"unknown type {rule.type}")  # pragma: no cover - load_mapping rejects these


def apply_mapping(path: Path, mapping: Mapping) -> ImportResult:
    headers, rows = read_rows(path)
    lower = {h.lower(): h for h in headers}
    missing_sources = []
    resolved: dict[str, str | None] = {}
    for rule in mapping.columns:
        found = next((lower[s.lower()] for s in rule.sources if s.lower() in lower), None)
        resolved[rule.name] = found
        if rule.sources and found is None:
            missing_sources.append(rule.name)

    ready: list[list[Any]] = []
    ready_rows: list[int] = []
    rejected: list[int] = []
    problems: list[Problem] = []
    fixed = 0
    for row_no, row in enumerate(rows, start=2):
        out: list[Any] = []
        reject = False
        for rule in mapping.columns:
            if not rule.sources:
                out.append(rule.value)
                continue
            src = resolved[rule.name]
            raw = row.get(src, "") if src else ""
            value, problem, changed = convert(rule, raw, mapping.day_first)
            if problem:
                is_warning = value is not None or not rule.required
                problems.append(
                    Problem(row_no, rule.name, raw, problem, "warning" if is_warning else "rejected")
                )
                reject = reject or not is_warning
            if changed and value is not None:
                fixed += 1
            out.append(value)
        if reject:
            rejected.append(row_no)
        else:
            ready.append(out)
            ready_rows.append(row_no)
    return ImportResult(
        mapping.headers, ready, ready_rows, rejected, problems, len(rows), missing_sources, fixed
    )


def upload_to_google_sheet(
    headers: list[str], rows: list[list[Any]], spreadsheet_id: str, worksheet: str, client: Any | None = None
) -> int:
    """Replace a worksheet's contents with the import-ready rows. Returns the number of rows written.

    Needs ``pip install gspread`` and a Google service account key file whose path is in
    ``GOOGLE_SERVICE_ACCOUNT_FILE``; share the target sheet with the service account email.
    No credentials are stored in this repository.
    """
    if client is None:
        try:
            import gspread  # type: ignore[import-not-found]
        except ImportError as exc:
            raise RuntimeError("Google Sheets upload needs 'pip install gspread'") from exc
        key_file = os.environ.get("GOOGLE_SERVICE_ACCOUNT_FILE")
        if not key_file:
            raise RuntimeError("set GOOGLE_SERVICE_ACCOUNT_FILE to your service account key file")
        client = gspread.service_account(filename=key_file)
    sheet = client.open_by_key(spreadsheet_id)
    try:
        ws = sheet.worksheet(worksheet)
    except Exception:
        ws = sheet.add_worksheet(title=worksheet, rows=len(rows) + 10, cols=len(headers))
    ws.clear()
    values = [headers] + [["" if v is None else v for v in r] for r in rows]
    ws.update(values, "A1", value_input_option="USER_ENTERED")
    return len(rows)


def run(
    path: Path, mapping_path: Path, out_csv: Path, errors_csv: Path, upload: tuple[str, str] | None = None
) -> tuple[ImportResult, QAReport]:
    mapping = load_mapping(mapping_path)
    result = apply_mapping(path, mapping)
    write_csv(out_csv, result.headers, result.ready)
    write_csv(
        errors_csv,
        ["Source row", "Column", "Value", "Problem", "Severity"],
        [[p.row, p.column, p.value, p.message, p.severity] for p in result.problems],
    )
    report = QAReport(job="Mapped import (Google Sheets-ready)", source=str(path))
    report.rows_in = result.rows_in
    report.rows_out = len(result.ready)
    report.fixed = result.fixed
    report.flagged = len(result.problems)
    report.check(
        "Every target column has a source column",
        not result.missing_sources,
        "missing: " + ", ".join(result.missing_sources)
        if result.missing_sources
        else f"{len(mapping.columns)} columns mapped",
    )
    report.check(
        "Row accounting: rows in = ready + held back",
        result.rows_in == len(result.ready) + len(result.rejected_rows),
        f"{result.rows_in} = {len(result.ready)} + {len(result.rejected_rows)}",
    )
    req_idx = [i for i, c in enumerate(mapping.columns) if c.required]
    report.check(
        "Required fields filled in every ready row",
        all(r[i] not in (None, "") for r in result.ready for i in req_idx),
        ", ".join(mapping.columns[i].name for i in req_idx),
    )
    date_idx = [i for i, c in enumerate(mapping.columns) if c.type == "date"]
    iso = re.compile(r"^\d{4}-\d{2}-\d{2}$")
    report.check(
        "Dates written as YYYY-MM-DD",
        all(r[i] is None or iso.match(str(r[i])) for r in result.ready for i in date_idx),
    )
    report.check(
        "Header row matches the template", result.headers == mapping.headers, ", ".join(result.headers)
    )
    if result.rejected_rows:
        report.notes.append(
            f"Rows held back (fix and re-run): {', '.join(map(str, result.rejected_rows))}. "
            f"Each reason is in {errors_csv.name}."
        )
    report.outputs += [out_csv.name, errors_csv.name]
    if upload:
        written = upload_to_google_sheet(result.headers, result.ready, upload[0], upload[1])
        report.notes.append(f"Uploaded {written} rows to Google Sheets worksheet '{upload[1]}'.")
    return result, report
