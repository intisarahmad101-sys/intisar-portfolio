from __future__ import annotations

import csv
from pathlib import Path

import pytest

from dataentry import importer
from dataentry.importer import ColumnRule, MappingError, convert, load_mapping


@pytest.fixture(scope="module")
def result():
    from tests.conftest import SAMPLES_IN

    return importer.apply_mapping(SAMPLES_IN / "client_export.csv", load_mapping(SAMPLES_IN / "mapping.yaml"))


def _write(tmp_path: Path, text: str) -> Path:
    p = tmp_path / "m.yaml"
    p.write_text(text, encoding="utf-8")
    return p


@pytest.mark.parametrize(
    ("text", "message"),
    [
        ("columns: [{name: a, source: A, type: colour}]", "unknown type"),
        ("columns: [{name: a}]", "needs a 'source'"),
        ("columns: [{name: a, source: A, type: choice}]", "choices"),
        ("columns: [{source: A}]", "needs a 'name'"),
        ("nothing: here", "'columns' list"),
        ("columns: [Phone #", "not valid YAML"),
    ],
)
def test_bad_mapping_is_explained(tmp_path: Path, text: str, message: str):
    with pytest.raises(MappingError, match=message):
        load_mapping(_write(tmp_path, text))


@pytest.mark.parametrize(
    ("rule", "raw", "value", "problem"),
    [
        (ColumnRule("n", ["x"], "name"), "NORA ELLIS", "Nora Ellis", None),
        (ColumnRule("e", ["x"], "email"), "JULIAN.COLE@EXAMPLE.COM", "julian.cole@example.com", None),
        (ColumnRule("p", ["x"], "phone"), "(206) 555-0119", "+1 206-555-0119", None),
        (ColumnRule("d", ["x"], "date"), "Jan 18, 2026", "2026-01-18", None),
        (ColumnRule("f", ["x"], "number", min=0), "$49", "49.00", None),
        (ColumnRule("i", ["x"], "integer"), "3.6", "4", None),
        (ColumnRule("b", ["x"], "bool"), "opted in", "TRUE", None),
        (ColumnRule("c", ["x"], "choice", choices=["Starter", "Pro"]), "pro", "Pro", None),
        (ColumnRule("f", ["x"], "number", min=0), "-5", None, "below the minimum"),
        (ColumnRule("f", ["x"], "number", max=100), "250", None, "above the maximum"),
        (ColumnRule("b", ["x"], "bool"), "perhaps", None, "not yes/no"),
        (ColumnRule("p", ["x"], "phone"), "555-0100", None, "not a valid US phone"),
        (ColumnRule("d", ["x"], "date", required=True), "", None, "required value is missing"),
    ],
)
def test_convert(rule, raw, value, problem):
    got, got_problem, _ = convert(rule, raw)
    assert got == value
    if problem:
        assert got_problem is not None and problem in got_problem
    else:
        assert got_problem is None


def test_text_that_looks_like_a_formula_is_neutralized():
    value, problem, _ = convert(ColumnRule("t", ["x"], "text"), '=HYPERLINK("http://bad.example")')
    assert value.startswith("'=") and problem is None


def test_ready_and_rejected_rows(result):
    assert result.ready_rows == [2, 3, 4, 8, 9, 11, 12]
    assert result.rejected_rows == [5, 6, 7, 10, 13]
    assert result.headers[-1] == "import_batch"
    assert all(row[-1] == "2026-02 web signups" for row in result.ready)


def test_optional_problems_are_warnings_and_cell_left_blank(result):
    stella = dict(zip(result.headers, result.ready[result.ready_rows.index(8)], strict=True))
    assert stella["phone"] is None and stella["monthly_fee_usd"] is None
    sev = {(p.row, p.column): p.severity for p in result.problems}
    assert sev[(8, "phone")] == "warning" and sev[(8, "monthly_fee_usd")] == "warning"
    assert sev[(7, "plan")] == "rejected" and sev[(10, "signup_date")] == "rejected"


def test_ambiguous_date_kept_with_warning(result):
    harper = dict(zip(result.headers, result.ready[0], strict=True))
    assert harper["signup_date"] == "2026-01-12"
    assert any(p.row == 2 and p.severity == "warning" for p in result.problems)


def test_missing_source_column_is_reported(tmp_path: Path, samples_in: Path):
    mapping = _write(
        tmp_path,
        "columns:\n  - {name: email, source: Email, type: email}\n"
        "  - {name: city, source: City, type: text}\n",
    )
    src = tmp_path / "in.csv"
    src.write_text("Email\nann@example.com\n", encoding="utf-8")
    res, report = importer.run(src, mapping, tmp_path / "out.csv", tmp_path / "err.csv")
    assert res.missing_sources == ["city"]
    assert not report.checks[0].passed


def test_run_writes_sheets_ready_csv(tmp_path: Path, samples_in: Path):
    out, err = tmp_path / "ready.csv", tmp_path / "errors.csv"
    _, report = importer.run(samples_in / "client_export.csv", samples_in / "mapping.yaml", out, err)
    with out.open(encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    assert len(rows) == 7 and rows[0]["marketing_opt_in"] == "TRUE"
    assert rows[0]["phone"] == "+1 206-555-0119"
    with err.open(encoding="utf-8") as fh:
        assert len(list(csv.DictReader(fh))) == report.flagged == 8
    assert report.all_checks_passed


class _Worksheet:
    def __init__(self) -> None:
        self.cleared = False
        self.values: list[list[object]] = []

    def clear(self) -> None:
        self.cleared = True

    def update(self, values, start, value_input_option):
        self.values = values


class _Spreadsheet:
    def __init__(self) -> None:
        self.ws = _Worksheet()

    def worksheet(self, name: str) -> _Worksheet:
        raise KeyError(name)

    def add_worksheet(self, title: str, rows: int, cols: int) -> _Worksheet:
        return self.ws


class _Client:
    def __init__(self) -> None:
        self.sheet = _Spreadsheet()

    def open_by_key(self, key: str) -> _Spreadsheet:
        assert key == "SHEET123"
        return self.sheet


def test_upload_to_google_sheet_with_client():
    client = _Client()
    n = importer.upload_to_google_sheet(["a", "b"], [[1, None]], "SHEET123", "Import", client=client)
    assert n == 1
    assert client.sheet.ws.cleared and client.sheet.ws.values == [["a", "b"], [1, ""]]


def test_upload_without_credentials_explains(monkeypatch):
    monkeypatch.delenv("GOOGLE_SERVICE_ACCOUNT_FILE", raising=False)
    with pytest.raises(RuntimeError, match="gspread|GOOGLE_SERVICE_ACCOUNT_FILE"):
        importer.upload_to_google_sheet(["a"], [], "id", "ws")
