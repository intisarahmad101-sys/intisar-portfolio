from __future__ import annotations

import csv
from pathlib import Path

import pytest
from openpyxl import Workbook, load_workbook

from dataentry import contacts
from dataentry.contacts import clean_email, clean_phone, company_key, normalize_country


@pytest.fixture(scope="module")
def result():
    from tests.conftest import SAMPLES_IN

    return contacts.clean_contacts(SAMPLES_IN / "contacts_messy.csv")


@pytest.mark.parametrize(
    ("raw", "email", "status"),
    [
        (" John.Carter@Example.com ", "john.carter@example.com", "valid"),
        ("olivia.brown@example,com", "olivia.brown@example.com", "fixed"),
        ("ava.martinez@example.con", "ava.martinez@example.com", "fixed"),
        ("ethan.clark@@example.com", "ethan.clark@example.com", "fixed"),
        ("noah wilson@example.com", "noah wilson@example.com", "invalid"),
        ("ahmed.raza@example", "ahmed.raza@example", "invalid"),
        ("", "", "missing"),
    ],
)
def test_clean_email(raw, email, status):
    got, got_status, _ = clean_email(raw)
    assert (got, got_status) == (email, status)


@pytest.mark.parametrize(
    ("raw", "region", "expected", "status"),
    [
        ("(415) 555-0132", "US", "+14155550132", "valid"),
        ("415.555.0147", "US", "+14155550147", "valid"),
        ("020 7946 0958", "GB", "+442079460958", "valid"),
        ("0491 570 156", "AU", "+61491570156", "valid"),
        ("+61 491 570 006", "US", "+61491570006", "valid"),
        ("ext 204", "US", "ext 204", "invalid"),
        ("555-0100", "US", "555-0100", "invalid"),
        ("", "US", "", "missing"),
    ],
)
def test_clean_phone(raw, region, expected, status):
    assert clean_phone(raw, region) == (expected, status)


def test_country_and_company_normalization():
    assert normalize_country("U.S.") == ("United States", "US")
    assert normalize_country("England") == ("United Kingdom", "GB")
    assert normalize_country("narnia") == ("Narnia", "US")
    assert company_key("Cedar & Pine Web Studio") == company_key("Cedar and Pine Web Studio")
    assert company_key("Harbor Analytics Inc") == company_key("harbor analytics")


def test_row_accounting(result):
    assert result.rows_in == 36
    assert len(result.contacts) + result.merged == result.rows_in
    assert result.merged == 5


def test_last_first_name_is_reordered_and_merged(result):
    john = next(c for c in result.contacts if c.full_name == "John Carter")
    assert john.source_rows == [2, 4]
    assert john.email == "john.carter@example.com"
    assert john.city == "San Francisco"


def test_merge_fills_blank_email_from_duplicate(result):
    daniel = next(c for c in result.contacts if c.full_name == "Daniel Kim")
    assert daniel.source_rows == [12, 13]
    assert daniel.email == "daniel.kim@example.com"
    assert daniel.issues == []


def test_shared_office_phone_is_not_merged(result):
    names = {c.full_name for c in result.contacts}
    assert {"Grace Patel", "Lucas Wright"} <= names
    pair = next(d for d in result.possible_duplicates if {d.row_a, d.row_b} == {21, 22})
    assert "shared office line" in pair.reason


def test_near_match_goes_to_review_not_merged(result):
    assert any({d.row_a, d.row_b} == {30, 31} for d in result.possible_duplicates)
    assert {"Samuel Green", "Sam Green"} <= {c.full_name for c in result.contacts}


def test_change_log_records_before_and_after(result):
    log = {(ch.row, ch.field): ch for ch in result.changes}
    assert log[(14, "Email")].after == "olivia.brown@example.com"
    assert log[(4, "Name")].before == "Carter, John"
    assert log[(13, "Name")].before == "daniel  kim"
    assert log[(19, "(whole row)")].after == "merged into row 18"
    assert all(ch.before != ch.after for ch in result.changes)
    assert contacts.unlogged_changes(result) == []


def test_unlogged_change_is_detected(result):
    import copy

    tampered = copy.deepcopy(result)
    tampered.contacts[1].city = "Oakland"  # row 3: city was already clean, so nothing is logged
    assert contacts.unlogged_changes(tampered) == [(3, "City")]


def test_unfixable_values_are_flagged_not_guessed(result):
    issues = {issue for c in result.contacts for issue in c.issues}
    assert "email 'noah wilson@example.com' is not a valid address" in issues
    assert "phone 'ext 204' is not a valid US number" in issues
    assert "no contact name (role or shared address?)" in issues


def test_outputs(tmp_path: Path, samples_in: Path):
    xlsx, out_csv = tmp_path / "c.xlsx", tmp_path / "c.csv"
    res, report = contacts.run(samples_in / "contacts_messy.csv", xlsx, out_csv)
    wb = load_workbook(xlsx)
    assert wb.sheetnames == [
        "Summary",
        "Clean contacts",
        "Change log",
        "Possible duplicates",
        "Needs review",
        "QA",
    ]
    assert wb["Change log"].max_row - 1 == len(res.changes) == report.fixed
    with out_csv.open(encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    assert len(rows) == 31 and rows[0]["Phone (E.164)"] == "+14155550132"
    assert report.all_checks_passed


def test_reads_xlsx_input(tmp_path: Path):
    wb = Workbook()
    ws = wb.active
    ws.append(["Full Name", "E-mail", "Mobile", "Country"])
    ws.append(["ZOE ADAMS", "Zoe.Adams@Example.com", "(614) 555-0133", "usa"])
    ws.append([None, None, None, None])
    ws.append(["zoe adams", "zoe.adams@example.com", "614 555 0133", "USA"])
    wb.save(tmp_path / "in.xlsx")
    res = contacts.clean_contacts(tmp_path / "in.xlsx")
    assert res.rows_in == 2 and len(res.contacts) == 1
    assert res.contacts[0].phone == "+16145550133"
