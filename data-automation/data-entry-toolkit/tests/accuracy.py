"""Measure each job against the hand-made answer keys in tests/expected/.

Used by tests/test_accuracy.py (which fails if accuracy drops or the README table goes
stale) and by scripts/measure_accuracy.py (which prints the table for the README).
"""

from __future__ import annotations

import csv
import json
from dataclasses import dataclass
from itertools import combinations
from pathlib import Path

from dataentry import contacts, importer, invoices, listings
from dataentry.tableio import read_rows

ROOT = Path(__file__).resolve().parents[1]
SAMPLES = ROOT / "samples" / "input"
EXPECTED = ROOT / "tests" / "expected"


@dataclass
class Metric:
    job: str
    what: str
    correct: int
    total: int

    @property
    def text(self) -> str:
        return f"{self.correct} / {self.total}"


def _money_eq(a: float | None, b: float | None) -> bool:
    if a is None or b is None:
        return a is b
    return abs(a - b) < 0.005


def measure_invoices() -> list[Metric]:
    key = json.loads((EXPECTED / "invoices_expected.json").read_text(encoding="utf-8"))
    got = {inv.file: inv for inv in invoices.extract_folder(SAMPLES / "invoices")}
    header_ok = header_total = 0
    wrong_fields: list[tuple[str, str]] = []
    item_ok = item_total = 0
    for file, exp in key["invoices"].items():
        inv = got[file]
        for fld in ("invoice_no", "vendor", "currency"):
            header_total += 1
            if getattr(inv, fld) == exp[fld]:
                header_ok += 1
            else:
                wrong_fields.append((file, fld))
        header_total += 1
        if (inv.date.isoformat() if inv.date else None) == exp["date"]:
            header_ok += 1
        else:
            wrong_fields.append((file, "date"))
        for fld in ("subtotal", "tax", "total"):
            header_total += 1
            if _money_eq(getattr(inv, fld), exp[fld]):
                header_ok += 1
            else:
                wrong_fields.append((file, fld))
        for i, (desc, qty, price, amount) in enumerate(exp["items"]):
            item_total += 4
            if i >= len(inv.items):
                continue
            it = inv.items[i]
            item_ok += (
                (it.description == desc)
                + (it.qty == qty)
                + _money_eq(it.unit_price, price)
                + _money_eq(it.amount, amount)
            )
        item_total += 4 * max(0, len(inv.items) - len(exp["items"]))  # extra lines count as wrong
    caught = sum(1 for file, fld in wrong_fields if any(f == fld for f, _ in got[file].issues))
    flagged = {f for f, inv in got.items() if inv.needs_review}
    expected_review = set(key["review"])
    return [
        Metric(
            "Invoices",
            "Header fields read correctly (number, date, vendor, currency, subtotal, tax, total)",
            header_ok,
            header_total,
        ),
        Metric(
            "Invoices",
            "Fields read wrong that were flagged for review (not passed silently)",
            caught,
            len(wrong_fields),
        ),
        Metric(
            "Invoices",
            "Line-item cells read correctly (description, qty, unit price, amount)",
            item_ok,
            item_total,
        ),
        Metric(
            "Invoices",
            "Invoices that needed a person, and were flagged",
            len(flagged & expected_review),
            len(expected_review),
        ),
        Metric(
            "Invoices",
            "Clean invoices left unflagged (no false alarms)",
            len(set(got) - expected_review - flagged),
            len(set(got) - expected_review),
        ),
    ]


def measure_contacts() -> list[Metric]:
    _, rows = read_rows(SAMPLES / "contacts_messy.csv")
    cleaned = {i: contacts.clean_row(raw, i, []) for i, raw in enumerate(rows, start=2)}
    with (EXPECTED / "contacts_expected.csv").open(encoding="utf-8") as fh:
        key = {int(r["row"]): r for r in csv.DictReader(fh)}
    names_ok = sum(
        1 for r, e in key.items() if (cleaned[r].first, cleaned[r].last) == (e["first"], e["last"])
    )
    phones_ok = sum(
        1
        for r, e in key.items()
        if (cleaned[r].phone if cleaned[r].phone_status == "valid" else "") == e["phone"]
    )
    emails_ok = 0
    for r, e in key.items():
        c = cleaned[r]
        status = {"valid": "yes", "fixed": "yes", "invalid": "no", "missing": "missing"}[c.email_status]
        emails_ok += c.email == e["email"] and status == e["email_ok"]

    dup_key = json.loads((EXPECTED / "contacts_duplicates.json").read_text(encoding="utf-8"))
    result = contacts.clean_contacts(SAMPLES / "contacts_messy.csv")
    merged_pairs = {frozenset(p) for c in result.contacts for p in combinations(c.source_rows, 2)}
    review_pairs = {frozenset((d.row_a, d.row_b)) for d in result.possible_duplicates}
    same = [frozenset(p) for p in dup_key["same_person"]]
    true_pairs = set(same)
    false_merges = [p for p in merged_pairs if p not in true_pairs]
    unsure = [frozenset(p) for p in dup_key["unsure"]]
    return [
        Metric("Contacts", "Names split and cased correctly", names_ok, len(key)),
        Metric("Contacts", "Emails repaired or correctly marked invalid/missing", emails_ok, len(key)),
        Metric("Contacts", "Phones converted to E.164 or correctly rejected", phones_ok, len(key)),
        Metric("Contacts", "True duplicates merged", sum(1 for p in same if p in merged_pairs), len(same)),
        Metric(
            "Contacts",
            "Look-alike pairs of different people kept apart (shared phone or company)",
            sum(1 for p in dup_key["not_same_person"] if frozenset(p) not in merged_pairs),
            len(dup_key["not_same_person"]),
        ),
        Metric(
            "Contacts",
            "Merges that were correct (wrong merges would lose a real contact)",
            len(merged_pairs) - len(false_merges),
            len(merged_pairs),
        ),
        Metric(
            "Contacts",
            "Uncertain pairs left for a person to decide",
            sum(1 for p in unsure if p in review_pairs),
            len(unsure),
        ),
    ]


def measure_listings() -> list[Metric]:
    result = listings.scrape(str(SAMPLES / "listings" / "page-1.html"), listings.LocalFetcher())
    with (EXPECTED / "listings_expected.csv").open(encoding="utf-8") as fh:
        key = list(csv.DictReader(fh))
    got = {str(i.data["name"]): i.data for i in result.listings}
    ok = total = 0
    for exp in key:
        row = got.get(exp["name"], {})
        for fld, exp_val in exp.items():
            total += 1
            val = row.get(fld)
            ok += ("" if val is None else str(val)) == exp_val
    return [
        Metric(
            "Listings",
            "Listings captured across all pages",
            sum(1 for e in key if e["name"] in got),
            len(key),
        ),
        Metric(
            "Listings",
            "Output rows that are unique listings (repeat across pages removed)",
            len(got) if len(got) == len(result.listings) else 0,
            len(result.listings),
        ),
        Metric("Listings", "Cells correct (missing fields left blank, not guessed)", ok, total),
    ]


def measure_import() -> list[Metric]:
    key = json.loads((EXPECTED / "import_expected.json").read_text(encoding="utf-8"))
    mapping = importer.load_mapping(SAMPLES / "mapping.yaml")
    result = importer.apply_mapping(SAMPLES / "client_export.csv", mapping)
    ready, rejected = set(result.ready_rows), set(result.rejected_rows)
    decided = sum(1 for r in key["ready_rows"] if r in ready) + sum(
        1 for r in key["rejected_rows"] if r in rejected
    )
    values_ok = values_total = 0
    for row, fields in key["ready_values"].items():
        if int(row) not in ready:
            values_total += len(fields)
            continue
        out = dict(zip(result.headers, result.ready[result.ready_rows.index(int(row))], strict=True))
        for fld, val in fields.items():
            values_total += 1
            values_ok += out.get(fld) == val
    return [
        Metric(
            "Import",
            "Rows correctly sent to the sheet or held back with a reason",
            decided,
            len(key["ready_rows"]) + len(key["rejected_rows"]),
        ),
        Metric("Import", "Spot-checked converted values correct", values_ok, values_total),
    ]


def measure_all() -> list[Metric]:
    return measure_invoices() + measure_contacts() + measure_listings() + measure_import()


def markdown_table(metrics: list[Metric]) -> str:
    lines = ["| Job | What was measured | Result |", "|---|---|---|"]
    lines += [f"| {m.job} | {m.what} | {m.text} |" for m in metrics]
    return "\n".join(lines)
