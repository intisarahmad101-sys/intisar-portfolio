"""The committed sample outputs must be exactly what the current code produces."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from openpyxl import load_workbook

from dataentry import contacts, importer, invoices, listings
from tests.conftest import SAMPLES_IN, SAMPLES_OUT

QA_FIELDS = ("rows_in", "rows_out", "fixed", "flagged", "checks_passed")


def _committed(name: str) -> dict:
    return json.loads((SAMPLES_OUT / name).read_text(encoding="utf-8"))


@pytest.mark.parametrize(
    ("qa_file", "job"),
    [
        ("invoices_qa.json", lambda t: invoices.run(SAMPLES_IN / "invoices", t / "x.xlsx")[1]),
        (
            "contacts_clean_qa.json",
            lambda t: contacts.run(SAMPLES_IN / "contacts_messy.csv", t / "x.xlsx")[1],
        ),
        (
            "listings_qa.json",
            lambda t: listings.run(str(SAMPLES_IN / "listings" / "page-1.html"), t / "x.xlsx", t / "x.csv")[
                1
            ],
        ),
        (
            "import_ready_qa.json",
            lambda t: importer.run(
                SAMPLES_IN / "client_export.csv", SAMPLES_IN / "mapping.yaml", t / "x.csv", t / "e.csv"
            )[1],
        ),
    ],
)
def test_committed_qa_reports_match_current_code(tmp_path: Path, qa_file, job):
    fresh = job(tmp_path).to_dict()
    committed = _committed(qa_file)
    assert {k: fresh[k] for k in QA_FIELDS} == {k: committed[k] for k in QA_FIELDS}
    assert [c["name"] for c in fresh["checks"]] == [c["name"] for c in committed["checks"]]


def test_committed_workbooks_open_and_start_with_summary():
    for name in ("invoices.xlsx", "contacts_clean.xlsx", "listings.xlsx"):
        wb = load_workbook(SAMPLES_OUT / name)
        assert wb.sheetnames[0] == "Summary"
        assert wb.sheetnames[-1] == "QA"
        for ws in wb.worksheets[1:-1]:
            assert ws.freeze_panes == "A2", f"{name}:{ws.title}"


def test_qa_sheet_header_row_is_styled_and_check_names_fit():
    for name in ("invoices.xlsx", "contacts_clean.xlsx", "listings.xlsx"):
        ws = load_workbook(SAMPLES_OUT / name)["QA"]
        header = next(r for r in range(1, ws.max_row + 1) if ws.cell(row=r, column=1).value == "Check")
        assert ws.cell(row=header, column=1).font.bold, f"{name}: QA header not styled"
        assert ws.cell(row=header - 1, column=1).fill.fill_type is None, f"{name}: blank row styled"
        longest = max(len(str(ws.cell(row=r, column=1).value or "")) for r in range(header, ws.max_row + 1))
        assert (ws.column_dimensions["A"].width or 0) >= longest, f"{name}: check names cut off"
