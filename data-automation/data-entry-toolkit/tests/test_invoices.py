from __future__ import annotations

from datetime import date
from pathlib import Path

import pytest
from openpyxl import load_workbook

from dataentry import invoices
from dataentry.invoices import parse_invoice_text


def test_classic_layout_fields(invoice_batch):
    inv = invoice_batch["brightline_INV-1001.pdf"]
    assert (inv.invoice_no, inv.date, inv.vendor, inv.currency) == (
        "INV-1001",
        date(2026, 3, 14),
        "Brightline Office Supply Co.",
        "USD",
    )
    assert (inv.subtotal, inv.tax_rate, inv.tax, inv.total) == (438.30, 8.25, 36.16, 474.46)
    assert [it.description for it in inv.items][0] == "Copy paper A4, 10 reams"
    assert inv.items[0].qty == 4 and inv.items[0].unit_price == 42.50


def test_modern_layout_reads_issue_date_not_due_date(invoice_batch):
    inv = invoice_batch["cedar_pine_20418.pdf"]
    assert inv.date == date(2026, 2, 7)
    assert inv.invoice_no == "20418"
    assert inv.total == 1325.00 and not inv.needs_review


def test_receipt_layout_and_gbp(invoice_batch):
    inv = invoice_batch["greenleaf_GL-88213.pdf"]
    assert inv.currency == "GBP"
    assert len(inv.items) == 3 and inv.items[0].description == "Office fruit box"
    assert inv.total == 55.22 and not inv.needs_review


def test_missing_subtotal_is_derived_not_flagged(invoice_batch):
    inv = invoice_batch["quickfix_QF-1177.pdf"]
    assert inv.subtotal == 55.92
    assert inv.derived == ["subtotal"]
    assert not inv.needs_review


def test_subtotal_mismatch_is_flagged(invoice_batch):
    inv = invoice_batch["summit_it_SIT-4410.pdf"]
    assert ("subtotal", "line items add up to 1,205.00, document says 1,250.00") in inv.issues


def test_missing_date_is_flagged(invoice_batch):
    inv = invoice_batch["bluewater_BWL-2290.pdf"]
    assert inv.date is None
    assert inv.confidence["date"] == 0.0
    assert any(f == "date" for f, _ in inv.issues)


def test_ambiguous_date_is_flagged(invoice_batch):
    inv = invoice_batch["harborview_HV-0392.pdf"]
    assert inv.confidence["date"] < invoices.REVIEW_THRESHOLD
    assert any("swapped" in reason for _, reason in inv.issues)


def test_duplicate_invoice_is_flagged_once(invoice_batch):
    first = invoice_batch["brightline_INV-1001.pdf"]
    resend = invoice_batch["brightline_resend_march.pdf"]
    assert not first.needs_review
    assert any("duplicate of brightline_INV-1001.pdf" in r for _, r in resend.issues)


def test_vendor_label_wins_and_bad_maths_flagged():
    text = "\n".join(
        [
            "TAX INVOICE",
            "From: Example Traders LLC",
            "Invoice Number: A-77",
            "Invoice date: 2026-05-01",
            "Item Qty Price Amount",
            "Widget 3 $10.00 $31.00",
            "Subtotal $31.00",
            "Tax (10%) $5.00",
            "Total $36.00",
        ]
    )
    inv = parse_invoice_text(text, "x.pdf")
    assert inv.vendor == "Example Traders LLC" and inv.confidence["vendor"] == 1.0
    fields = {f for f, _ in inv.issues}
    assert {"line_items", "tax"} <= fields


def test_no_currency_symbol_is_assumed_and_flagged():
    inv = parse_invoice_text(
        "Acme\nInvoice No: 5\nDate: 2026-01-01\nItem Qty Rate Total\nThing 1 5.00 5.00\nTotal 5.00", "y.pdf"
    )
    assert inv.currency == "USD"
    assert ("currency", "no currency symbol; assumed USD") in inv.issues


def test_scanned_pdf_without_text_is_reported(tmp_path: Path):
    canvas = pytest.importorskip("reportlab.pdfgen.canvas")
    c = canvas.Canvas(str(tmp_path / "scan.pdf"))
    c.rect(50, 50, 200, 200, fill=1)
    c.showPage()
    c.save()
    (tmp_path / "broken.pdf").write_bytes(b"%PDF-1.4 not really a pdf")
    result = {i.file: i for i in invoices.extract_folder(tmp_path)}
    assert "no text layer" in result["scan.pdf"].issues[0][1]
    assert "could not read PDF" in result["broken.pdf"].issues[0][1]


def test_workbook_layout(tmp_path: Path, samples_in: Path):
    out = tmp_path / "inv.xlsx"
    invs, report = invoices.run(samples_in / "invoices", out)
    wb = load_workbook(out)
    assert wb.sheetnames == ["Summary", "Invoices", "Line items", "Needs review", "QA"]
    ws = wb["Invoices"]
    assert ws.freeze_panes == "A2"
    assert ws["C2"].number_format == "yyyy-mm-dd"
    assert ws["I2"].number_format == "#,##0.00"
    last = len(invs) + 1
    gbp_total = ws.cell(row=last + 2, column=9).value
    assert gbp_total == f'=SUMIFS(I2:I{last},E2:E{last},"GBP",K2:K{last},"<>Duplicate")'
    statuses = [ws.cell(row=r, column=11).value for r in range(2, last + 1)]
    assert statuses.count("Duplicate") == 1 and statuses.count("Needs review") == 3
    review = wb["Needs review"]
    assert review.max_row - 1 == report.flagged == 4
    assert wb["Line items"].max_row - 1 == 31


def test_qa_report_counts(tmp_path: Path, samples_in: Path):
    _, report = invoices.run(samples_in / "invoices", tmp_path / "i.xlsx")
    assert (report.rows_in, report.rows_out, report.fixed, report.flagged) == (10, 10, 1, 4)
    failed = {c.name for c in report.checks if not c.passed}
    assert failed == {"Invoice date found", "Line items add up to the subtotal", "No duplicate invoices"}
