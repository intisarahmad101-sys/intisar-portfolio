"""Job 2: clean a messy contact list (CSV or XLSX).

What it does, row by row: splits or joins names and fixes their casing, trims and
lower-cases emails, repairs obvious typos (",com", ".con", "@@") and flags anything it
cannot repair, turns every phone number into E.164 using the row's country, tidies
companies, cities and countries, then finds duplicates. Exact duplicates (same email,
or same phone and same name) are merged; near matches go to a "Possible duplicates"
sheet for a person to decide. Every single change is written to a change log.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

import phonenumbers
from openpyxl.worksheet.datavalidation import DataValidation
from rapidfuzz import fuzz

from .excel import BAD_FILL, REVIEW_FILL, new_workbook, write_qa_sheet, write_summary_sheet, write_table
from .parsing import collapse_spaces, smart_title
from .qa import QAReport
from .tableio import read_rows, write_csv

EMAIL_RE = re.compile(r"^[a-z0-9._%+\-]+@[a-z0-9\-]+(?:\.[a-z0-9\-]+)*\.[a-z]{2,}$")
EMAIL_FIXES: list[tuple[re.Pattern[str], str, str]] = [
    (re.compile(r"@@+"), "@", "double @"),
    (re.compile(r",(com|org|net|co)\b"), r".\1", "comma instead of dot"),
    (re.compile(r"\.con$"), ".com", "'.con' typo"),
    (re.compile(r"\.cmo$"), ".com", "'.cmo' typo"),
]
COUNTRIES: dict[str, tuple[str, str]] = {
    "us": ("United States", "US"),
    "usa": ("United States", "US"),
    "u.s.": ("United States", "US"),
    "u.s.a.": ("United States", "US"),
    "united states": ("United States", "US"),
    "united states of america": ("United States", "US"),
    "uk": ("United Kingdom", "GB"),
    "u.k.": ("United Kingdom", "GB"),
    "gb": ("United Kingdom", "GB"),
    "england": ("United Kingdom", "GB"),
    "scotland": ("United Kingdom", "GB"),
    "wales": ("United Kingdom", "GB"),
    "united kingdom": ("United Kingdom", "GB"),
    "great britain": ("United Kingdom", "GB"),
    "au": ("Australia", "AU"),
    "australia": ("Australia", "AU"),
    "ca": ("Canada", "CA"),
    "canada": ("Canada", "CA"),
    "uae": ("United Arab Emirates", "AE"),
    "united arab emirates": ("United Arab Emirates", "AE"),
    "pk": ("Pakistan", "PK"),
    "pakistan": ("Pakistan", "PK"),
}
CITY_ALIASES = {"sf": "San Francisco", "nyc": "New York", "la": "Los Angeles"}
COMPANY_SUFFIXES = re.compile(r"\b(inc|llc|ltd|limited|co|corp|corporation|company|plc)\b\.?", re.I)
AUTO_MERGE_NAME = 90
REVIEW_NAME = 80

OUT_HEADERS = [
    "First name",
    "Last name",
    "Full name",
    "Email",
    "Email status",
    "Phone (E.164)",
    "Phone status",
    "Company",
    "City",
    "Country",
    "Source rows",
]


@dataclass
class Change:
    row: int
    field: str
    before: str
    after: str
    rule: str


@dataclass
class Contact:
    row: int
    first: str = ""
    last: str = ""
    email: str = ""
    email_status: str = ""
    phone: str = ""
    phone_status: str = ""
    company: str = ""
    city: str = ""
    country: str = ""
    region: str = "US"
    source_rows: list[int] = field(default_factory=list)
    issues: list[str] = field(default_factory=list)

    @property
    def full_name(self) -> str:
        return " ".join(p for p in (self.first, self.last) if p)

    def as_row(self) -> list[str]:
        return [
            self.first,
            self.last,
            self.full_name,
            self.email,
            self.email_status.capitalize(),
            self.phone,
            self.phone_status.capitalize(),
            self.company,
            self.city,
            self.country,
            ", ".join(str(r) for r in self.source_rows),
        ]


@dataclass
class DuplicatePair:
    row_a: int
    row_b: int
    name_a: str
    name_b: str
    score: int
    reason: str


@dataclass
class CleanResult:
    contacts: list[Contact]
    changes: list[Change]
    possible_duplicates: list[DuplicatePair]
    merged: int
    rows_in: int
    raw_rows: dict[int, dict[str, str]] = field(default_factory=dict)


def _get(raw: dict[str, str], *names: str) -> str:
    lowered = {k.strip().lower(): v for k, v in raw.items()}
    for n in names:
        if n in lowered and lowered[n] is not None:
            return str(lowered[n])
    return ""


def clean_email(value: str) -> tuple[str, str, list[str]]:
    """Return (email, status, notes). Status is valid, fixed, invalid or missing."""
    notes: list[str] = []
    email = value.strip().lower()
    if not email:
        return "", "missing", notes
    for pattern, repl, label in EMAIL_FIXES:
        new = pattern.sub(repl, email)
        if new != email:
            notes.append(label)
            email = new
    if EMAIL_RE.match(email):
        return email, ("fixed" if notes else "valid"), notes
    return email, "invalid", notes


def clean_phone(value: str, region: str) -> tuple[str, str]:
    """Return (phone, status). Valid numbers come back in E.164; anything else is returned as typed."""
    raw = collapse_spaces(value)
    if not raw:
        return "", "missing"
    try:
        num = phonenumbers.parse(raw, region)
    except phonenumbers.NumberParseException:
        return raw, "invalid"
    if phonenumbers.is_valid_number(num):
        return phonenumbers.format_number(num, phonenumbers.PhoneNumberFormat.E164), "valid"
    return raw, "invalid"


def normalize_country(value: str) -> tuple[str, str]:
    key = collapse_spaces(value).lower()
    if key in COUNTRIES:
        return COUNTRIES[key]
    return (smart_title(value) if value.strip() else ""), "US"


def tidy_company(value: str) -> str:
    v = collapse_spaces(value)
    if v and (v.islower() or v.isupper()):
        v = " ".join(w if w == "&" else smart_title(w) for w in v.split(" "))
    return v


def company_key(value: str) -> str:
    v = value.lower().replace("&", " and ")
    v = COMPANY_SUFFIXES.sub(" ", v)
    return re.sub(r"[^a-z0-9]+", " ", v).strip()


def _log(changes: list[Change], row: int, fld: str, before: str, after: str, rule: str) -> None:
    if before != after:
        changes.append(Change(row, fld, before, after, rule))


def clean_row(raw: dict[str, str], row: int, changes: list[Change]) -> Contact:
    c = Contact(row=row, source_rows=[row])
    raw_name = _get(raw, "name", "full name", "contact", "contact name")
    name = collapse_spaces(raw_name)
    first = first_col = collapse_spaces(_get(raw, "first", "first name", "firstname", "given name"))
    last = last_col = collapse_spaces(_get(raw, "last", "last name", "lastname", "surname", "family name"))
    split_rule = ""
    if not first and not last and name:
        if "," in name:
            last, _, first = (p.strip() for p in name.partition(","))
            split_rule = "'Last, First' reordered and split"
        else:
            parts = name.split(" ")
            first, last = parts[0], " ".join(parts[1:])
    c.first, c.last = smart_title(first), smart_title(last, surname=True)
    if split_rule or (name and not (first_col or last_col) and c.full_name != name):
        rule = split_rule or "name casing"
        _log(changes, row, "Name", raw_name, c.full_name, rule)
    else:
        if first and c.first != first:
            _log(changes, row, "First name", first, c.first, "name casing")
        if last and c.last != last:
            _log(changes, row, "Last name", last, c.last, "name casing")
    if not c.full_name:
        c.issues.append("no contact name (role or shared address?)")

    raw_email = _get(raw, "email", "e-mail", "email address", "e-mail address")
    c.email, c.email_status, notes = clean_email(raw_email)
    if raw_email.strip() != raw_email or raw_email.strip().lower() != raw_email.strip():
        _log(changes, row, "Email", raw_email, raw_email.strip().lower(), "trimmed and lower-cased")
    if notes:
        _log(changes, row, "Email", raw_email.strip().lower(), c.email, "repaired: " + ", ".join(notes))
    if c.email_status == "invalid":
        c.issues.append(f"email '{c.email}' is not a valid address")
    elif c.email_status == "missing":
        c.issues.append("no email")

    raw_country = _get(raw, "country")
    c.country, c.region = normalize_country(raw_country)
    _log(changes, row, "Country", raw_country, c.country, "country name standardized")

    raw_city = _get(raw, "city", "town")
    city = collapse_spaces(raw_city)
    c.city = CITY_ALIASES.get(city.lower(), smart_title(city))
    _log(changes, row, "City", raw_city, c.city, "city casing / abbreviation")

    raw_company = _get(raw, "company", "organisation", "organization", "business")
    c.company = tidy_company(raw_company)
    _log(changes, row, "Company", raw_company, c.company, "company spacing / casing")

    raw_phone = _get(raw, "phone", "phone number", "mobile", "tel", "telephone")
    c.phone, c.phone_status = clean_phone(raw_phone, c.region)
    if c.phone_status == "valid":
        _log(changes, row, "Phone", raw_phone, c.phone, f"converted to E.164 ({c.region})")
    elif c.phone_status == "invalid":
        c.issues.append(f"phone '{c.phone}' is not a valid {c.region} number")
    return c


class _UnionFind:
    def __init__(self, n: int) -> None:
        self.parent = list(range(n))

    def find(self, i: int) -> int:
        while self.parent[i] != i:
            self.parent[i] = self.parent[self.parent[i]]
            i = self.parent[i]
        return i

    def union(self, a: int, b: int) -> None:
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.parent[max(ra, rb)] = min(ra, rb)


def name_score(a: Contact, b: Contact) -> int:
    return int(round(fuzz.token_sort_ratio(a.full_name.lower(), b.full_name.lower())))


def match_reason(a: Contact, b: Contact) -> str | None:
    """Why two contacts are the same person, or None. Only safe, explainable rules merge."""
    if a.email and a.email == b.email and a.email_status != "invalid":
        return "same email"
    score = name_score(a, b) if a.full_name and b.full_name else 0
    if a.phone_status == "valid" and a.phone == b.phone and score >= AUTO_MERGE_NAME:
        return "same phone and same name"
    same_company = company_key(a.company) == company_key(b.company) and bool(company_key(a.company))
    if score >= 96 and same_company and (not a.email or not b.email):
        return "same name and company, one email blank"
    return None


def find_duplicates(
    contacts: list[Contact],
) -> tuple[list[list[int]], list[tuple[int, int, str]], list[DuplicatePair]]:
    uf = _UnionFind(len(contacts))
    merges: list[tuple[int, int, str]] = []
    for i in range(len(contacts)):
        for j in range(i + 1, len(contacts)):
            reason = match_reason(contacts[i], contacts[j])
            if reason and uf.find(i) != uf.find(j):
                uf.union(i, j)
                merges.append((i, j, reason))
    groups: dict[int, list[int]] = {}
    for i in range(len(contacts)):
        groups.setdefault(uf.find(i), []).append(i)

    review: list[DuplicatePair] = []
    for i in range(len(contacts)):
        for j in range(i + 1, len(contacts)):
            if uf.find(i) == uf.find(j):
                continue
            a, b = contacts[i], contacts[j]
            score = name_score(a, b) if a.full_name and b.full_name else 0
            same_company = bool(company_key(a.company)) and company_key(a.company) == company_key(b.company)
            if a.phone_status == "valid" and a.phone == b.phone:
                reason = (
                    "same phone, similar names"
                    if score >= REVIEW_NAME
                    else "same phone, different names (shared office line?)"
                )
                review.append(DuplicatePair(a.row, b.row, a.full_name, b.full_name, score, reason))
            elif score >= REVIEW_NAME and same_company:
                review.append(
                    DuplicatePair(
                        a.row, b.row, a.full_name, b.full_name, score, "similar names at the same company"
                    )
                )
    return list(groups.values()), merges, review


def _merge(group: list[Contact], changes: list[Change], reasons: dict[int, str]) -> Contact:
    master = group[0]
    for other in group[1:]:
        for attr in ("first", "last", "email", "phone", "company", "city", "country"):
            if not getattr(master, attr) and getattr(other, attr):
                setattr(master, attr, getattr(other, attr))
                if attr == "email":
                    master.email_status = other.email_status
                if attr == "phone":
                    master.phone_status = other.phone_status
                _log(
                    changes,
                    master.row,
                    attr.capitalize(),
                    "",
                    getattr(other, attr),
                    f"blank filled from duplicate row {other.row}",
                )
        master.source_rows.append(other.row)
        changes.append(
            Change(
                other.row,
                "(whole row)",
                f"row {other.row}",
                f"merged into row {master.row}",
                f"duplicate: {reasons.get(other.row, 'match')}",
            )
        )
    master.issues = [i for i in master.issues if not (i == "no email" and master.email)]
    if master.phone_status == "valid":
        master.issues = [i for i in master.issues if not i.startswith("phone ")]
    return master


def clean_contacts(path: Path) -> CleanResult:
    _, raw_rows = read_rows(path)
    changes: list[Change] = []
    contacts = [clean_row(raw, i, changes) for i, raw in enumerate(raw_rows, start=2)]
    groups, merges, review = find_duplicates(contacts)
    reasons = {contacts[j].row: reason for _, j, reason in merges}
    out = [_merge([contacts[i] for i in sorted(g)], changes, reasons) for g in sorted(groups, key=min)]
    merged = len(contacts) - len(out)
    changes.sort(key=lambda ch: ch.row)
    raw_by_row = dict(enumerate(raw_rows, start=2))
    return CleanResult(out, changes, review, merged, len(contacts), raw_by_row)


AUDITED_FIELDS = {
    "Email": ("email", ("email", "e-mail", "email address", "e-mail address")),
    "Phone": ("phone", ("phone", "phone number", "mobile", "tel", "telephone")),
    "Company": ("company", ("company", "organisation", "organization", "business")),
    "City": ("city", ("city", "town")),
    "Country": ("country", ("country",)),
}


def unlogged_changes(result: CleanResult) -> list[tuple[int, str]]:
    """Output values that differ from the source cell but have no change-log entry (should be none)."""
    logged = {(ch.row, ch.field) for ch in result.changes}
    missing = []
    for c in result.contacts:
        raw = result.raw_rows.get(c.row, {})
        for label, (attr, names) in AUDITED_FIELDS.items():
            before = _get(raw, *names)
            after = getattr(c, attr)
            if after != before and after != collapse_spaces(before) and (c.row, label) not in logged:
                missing.append((c.row, label))
    return missing


def write_outputs(result: CleanResult, out_xlsx: Path, out_csv: Path | None, report: QAReport) -> None:
    wb, summary = new_workbook()
    write_summary_sheet(
        summary,
        "Contact list cleanup",
        report,
        [
            ("Clean contacts", "One row per person, ready to import into a CRM or mailing tool"),
            ("Change log", "Every value that was changed: row, field, before, after, rule"),
            ("Possible duplicates", "Near matches that were NOT merged; a person decides"),
            ("Needs review", "Rows with an email or phone that could not be repaired"),
            ("QA", "Checks run on the output"),
        ],
    )
    ws = wb.create_sheet("Clean contacts")
    write_table(
        ws,
        OUT_HEADERS,
        [c.as_row() for c in result.contacts],
        widths={"Email": 34, "Company": 28, "Full name": 24, "Source rows": 12},
        center=("Email status", "Phone status", "Source rows"),
    )
    for r, c in enumerate(result.contacts, start=2):
        if c.email_status in {"invalid", "missing"}:
            ws.cell(row=r, column=5).fill = BAD_FILL if c.email_status == "invalid" else REVIEW_FILL
        if c.phone_status in {"invalid", "missing"}:
            ws.cell(row=r, column=7).fill = BAD_FILL if c.phone_status == "invalid" else REVIEW_FILL
    log = wb.create_sheet("Change log")
    write_table(
        log,
        ["Source row", "Field", "Before", "After", "Rule"],
        [[ch.row, ch.field, ch.before, ch.after, ch.rule] for ch in result.changes],
        widths={"Before": 32, "After": 32, "Rule": 44},
        center=("Source row",),
    )
    dup = wb.create_sheet("Possible duplicates")
    write_table(
        dup,
        ["Row A", "Row B", "Name A", "Name B", "Name match %", "Why", "Decision"],
        [[d.row_a, d.row_b, d.name_a, d.name_b, d.score, d.reason, ""] for d in result.possible_duplicates],
        widths={"Why": 44, "Decision": 14},
        center=("Row A", "Row B", "Name match %", "Decision"),
    )
    if result.possible_duplicates:
        choice = DataValidation(type="list", formula1='"Merge,Keep both"', allow_blank=True)
        choice.prompt, choice.promptTitle = "Pick Merge or Keep both", "Decision"
        dup.add_data_validation(choice)
        choice.add(f"G2:G{len(result.possible_duplicates) + 1}")
    rev = wb.create_sheet("Needs review")
    write_table(
        rev,
        ["Source rows", "Full name", "Email", "Phone", "Company", "Issue"],
        [
            [", ".join(map(str, c.source_rows)), c.full_name, c.email, c.phone, c.company, issue]
            for c in result.contacts
            for issue in c.issues
        ],
        widths={"Issue": 48, "Email": 32},
        center=("Source rows",),
    )
    write_qa_sheet(wb.create_sheet("QA"), report)
    out_xlsx.parent.mkdir(parents=True, exist_ok=True)
    wb.save(out_xlsx)
    if out_csv:
        write_csv(out_csv, OUT_HEADERS, [c.as_row() for c in result.contacts])


def run(path: Path, out_xlsx: Path, out_csv: Path | None = None) -> tuple[CleanResult, QAReport]:
    result = clean_contacts(path)
    report = QAReport(job="Contact list cleanup", source=str(path))
    report.rows_in = result.rows_in
    report.rows_out = len(result.contacts)
    report.fixed = len(result.changes)
    needs_review = sum(len(c.issues) for c in result.contacts)
    report.flagged = needs_review + len(result.possible_duplicates)
    report.check(
        "Row accounting: rows in = rows out + merged duplicates",
        result.rows_in == len(result.contacts) + result.merged,
        f"{result.rows_in} = {len(result.contacts)} + {result.merged}",
    )
    emails = [c.email for c in result.contacts if c.email]
    report.check(
        "No two output rows share an email", len(emails) == len(set(emails)), f"{len(emails)} emails"
    )
    bad_email = [c for c in result.contacts if c.email and c.email_status not in {"valid", "fixed"}]
    report.check(
        "Every email is valid or flagged",
        all(c.issues for c in bad_email),
        f"{len(bad_email)} invalid, all on the Needs review sheet",
    )
    e164 = re.compile(r"^\+[1-9]\d{6,14}$")
    phone_ok = all(e164.match(c.phone) for c in result.contacts if c.phone_status == "valid")
    report.check(
        "Every valid phone is in E.164 format",
        phone_ok,
        f"{sum(1 for c in result.contacts if c.phone_status == 'valid')} phones",
    )
    unlogged = unlogged_changes(result)
    report.check(
        "Every changed email, phone, company, city and country is in the change log",
        not unlogged,
        f"{len(result.changes)} changes logged"
        + (", missing: " + ", ".join(f"row {r} {f}" for r, f in unlogged) if unlogged else ", none missing"),
    )
    report.notes.append(f"{result.merged} duplicate rows merged (same email, or same phone and same name).")
    report.notes.append(
        f"{len(result.possible_duplicates)} near matches left unmerged on 'Possible duplicates' "
        "for a person to decide."
    )
    report.outputs.append(out_xlsx.name)
    if out_csv:
        report.outputs.append(out_csv.name)
    write_outputs(result, out_xlsx, out_csv, report)
    return result, report
