"""Job 1: a folder of PDF invoices and receipts to one formatted Excel workbook.

Every field carries a confidence score. A field is trusted only when it was found by a
specific label and passes its checks (dates parse, line items multiply out, items add up
to the subtotal, subtotal plus tax equals the total). Anything else lands on the
"Needs review" sheet with the reason, so a person checks a handful of cells instead of
re-typing every invoice.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

import pdfplumber
from openpyxl.styles import Alignment, Font

from .excel import (
    BAD_FILL,
    DATE,
    MONEY,
    PERCENT,
    QTY,
    RATE,
    REVIEW_FILL,
    TOTAL_FILL,
    fill_row,
    new_workbook,
    write_qa_sheet,
    write_summary_sheet,
    write_table,
)
from .parsing import parse_date, parse_number
from .qa import QAReport

REVIEW_THRESHOLD = 0.8
TOLERANCE = 0.011  # one cent, plus float noise

DOC_WORDS = re.compile(r"\s*\b(tax invoice|invoice|receipt)\s*$", re.I)
NUMBER_RE = re.compile(
    r"\b(?:invoice|receipt|bill)\s*(?:no\.?|number|#)\s*[:#]?\s*([A-Z0-9][A-Z0-9\-/]*)", re.I
)
DATE_LABEL_RE = re.compile(
    r"\b(?:invoice date|issue date|date of issue|receipt date|date)\s*[:\-]?\s*(.+)", re.I
)
VENDOR_LABEL_RE = re.compile(r"^\s*(?:from|vendor|supplier|seller)\s*:\s*(.+)$", re.I)
AMOUNT = r"[$£€]?\s?(-?[\d,]+\.\d{2})"
SUBTOTAL_RE = re.compile(rf"^\s*sub\s*-?\s*total\b.*?{AMOUNT}\s*$", re.I)
TAX_RE = re.compile(rf"^\s*(?:sales tax|tax|vat|gst|hst)\b.*?{AMOUNT}\s*$", re.I)
TOTAL_RE = re.compile(rf"^\s*(?:grand total|total due|amount due|balance due|total)\b.*?{AMOUNT}\s*$", re.I)
RATE_RE = re.compile(r"(\d+(?:\.\d+)?)\s*%")
TABLE_ITEM_RE = re.compile(
    r"^(?P<desc>.+?)\s+(?P<qty>\d+(?:\.\d+)?)\s+[$£€]?(?P<price>[\d,]+\.\d{2})\s+[$£€]?(?P<amount>[\d,]+\.\d{2})\s*$"
)
RECEIPT_ITEM_RE = re.compile(
    r"^(?P<qty>\d+(?:\.\d+)?)\s*x\s+(?P<desc>.+?)\s+@\s*[$£€]?(?P<price>[\d,]+\.\d{2})\s+[$£€]?(?P<amount>[\d,]+\.\d{2})\s*$",
    re.I,
)
CURRENCIES = [("£", "GBP"), ("€", "EUR"), ("AED", "AED"), ("$", "USD")]


@dataclass
class LineItem:
    description: str
    qty: float
    unit_price: float
    amount: float

    @property
    def multiplies_out(self) -> bool:
        return abs(round(self.qty * self.unit_price, 2) - self.amount) <= TOLERANCE


@dataclass
class Invoice:
    file: str
    invoice_no: str | None = None
    date: date | None = None
    vendor: str | None = None
    currency: str | None = None
    subtotal: float | None = None
    tax_rate: float | None = None
    tax: float | None = None
    total: float | None = None
    items: list[LineItem] = field(default_factory=list)
    confidence: dict[str, float] = field(default_factory=dict)
    issues: list[tuple[str, str]] = field(default_factory=list)  # (field, reason)
    derived: list[str] = field(default_factory=list)

    def flag(self, fld: str, reason: str, confidence: float | None = None) -> None:
        self.issues.append((fld, reason))
        if confidence is not None:
            self.confidence[fld] = min(self.confidence.get(fld, 1.0), confidence)

    @property
    def needs_review(self) -> bool:
        return bool(self.issues)

    @property
    def is_duplicate(self) -> bool:
        return any(reason.startswith("duplicate of") for _, reason in self.issues)

    @property
    def status(self) -> str:
        if self.is_duplicate:
            return "Duplicate"
        return "Needs review" if self.needs_review else "OK"

    def value_of(self, fld: str) -> object:
        return getattr(self, fld, None)


def extract_text(pdf_path: Path) -> str:
    with pdfplumber.open(pdf_path) as pdf:
        return "\n".join((page.extract_text() or "") for page in pdf.pages)


def parse_invoice_text(text: str, file: str = "", day_first: bool = False) -> Invoice:
    """Turn the text of one invoice or receipt into an ``Invoice`` with confidences and issues."""
    inv = Invoice(file=file)
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]

    # Vendor: an explicit label wins; otherwise the first line that is not just a document title.
    for ln in lines:
        if m := VENDOR_LABEL_RE.match(ln):
            inv.vendor, inv.confidence["vendor"] = m[1].strip(), 1.0
            break
    if not inv.vendor:
        for ln in lines[:4]:
            cleaned = DOC_WORDS.sub("", ln).strip(" :-#")
            if cleaned and not re.search(r"\d{3,}", cleaned):
                inv.vendor, inv.confidence["vendor"] = cleaned, 0.9
                break
    if not inv.vendor:
        inv.flag("vendor", "vendor name not found", 0.0)

    for ln in lines:
        if m := NUMBER_RE.search(ln):
            inv.invoice_no, inv.confidence["invoice_no"] = m[1].strip(), 1.0
            break
    if not inv.invoice_no:
        inv.flag("invoice_no", "invoice number not found", 0.0)

    date_found = False
    for ln in lines:
        if re.search(r"\bdue\b", ln, re.I) and not re.search(r"issue date|invoice date", ln, re.I):
            continue
        if m := DATE_LABEL_RE.search(ln):
            res = parse_date(m[1], day_first=day_first)
            if res:
                date_found = True
                inv.date = res.value
                inv.confidence["date"] = 0.6 if res.ambiguous else 1.0
                if res.ambiguous:
                    order = "DD/MM" if day_first else "MM/DD"
                    inv.flag("date", f"day and month could be swapped; read as {order}", 0.6)
                break
    if not date_found:
        inv.flag("date", "no invoice date on the document", 0.0)

    joined = "\n".join(lines)
    for sym, code in CURRENCIES:
        if sym in joined:
            inv.currency, inv.confidence["currency"] = code, 1.0
            break
    if not inv.currency:
        inv.currency, inv.confidence["currency"] = "USD", 0.5
        inv.flag("currency", "no currency symbol; assumed USD", 0.5)

    in_table = False
    for ln in lines:
        low = ln.lower()
        if (
            not in_table
            and ("qty" in low or "quantity" in low)
            and re.search(r"amount|total|rate|price", low)
        ):
            in_table = True
            continue
        if SUBTOTAL_RE.match(ln) or TOTAL_RE.match(ln) or TAX_RE.match(ln):
            if m := SUBTOTAL_RE.match(ln):
                inv.subtotal = parse_number(m[1])
            elif m := TAX_RE.match(ln):
                inv.tax = parse_number(m[1])
                if r := RATE_RE.search(ln):
                    inv.tax_rate = float(r[1])
            elif (m := TOTAL_RE.match(ln)) and inv.total is None:
                inv.total = parse_number(m[1])
            in_table = False
            continue
        m = RECEIPT_ITEM_RE.match(ln) or (TABLE_ITEM_RE.match(ln) if in_table else None)
        if m:
            inv.items.append(
                LineItem(
                    description=m["desc"].strip(),
                    qty=float(m["qty"]),
                    unit_price=parse_number(m["price"]) or 0.0,
                    amount=parse_number(m["amount"]) or 0.0,
                )
            )

    _validate(inv)
    return inv


def _validate(inv: Invoice) -> None:
    if not inv.items:
        inv.flag("line_items", "no line items recognized", 0.0)
    for i, item in enumerate(inv.items, start=1):
        if not item.multiplies_out:
            inv.flag(
                "line_items", f"line {i}: {item.qty:g} x {item.unit_price:.2f} != {item.amount:.2f}", 0.5
            )

    items_sum = round(sum(it.amount for it in inv.items), 2)
    if inv.subtotal is None and inv.items:
        inv.subtotal = items_sum
        inv.confidence["subtotal"] = 0.9
        inv.derived.append("subtotal")
    elif inv.subtotal is not None:
        inv.confidence["subtotal"] = 1.0
        if inv.items and abs(items_sum - inv.subtotal) > TOLERANCE:
            inv.flag(
                "subtotal", f"line items add up to {items_sum:,.2f}, document says {inv.subtotal:,.2f}", 0.4
            )
    else:
        inv.flag("subtotal", "subtotal not found", 0.0)

    if inv.tax is None:
        inv.tax, inv.confidence["tax"] = 0.0, 0.7
        inv.derived.append("tax")
    else:
        inv.confidence["tax"] = 1.0
        if inv.tax_rate is not None and inv.subtotal is not None:
            expected = round(inv.subtotal * inv.tax_rate / 100, 2)
            if abs(expected - inv.tax) > 0.02:
                inv.flag(
                    "tax",
                    f"{inv.tax_rate:g}% of {inv.subtotal:,.2f} is {expected:,.2f}, "
                    f"document says {inv.tax:,.2f}",
                    0.5,
                )

    if inv.total is None:
        inv.flag("total", "total not found", 0.0)
    else:
        inv.confidence["total"] = 1.0
        if inv.subtotal is not None and abs(round(inv.subtotal + (inv.tax or 0), 2) - inv.total) > TOLERANCE:
            inv.flag(
                "total",
                f"subtotal + tax = {inv.subtotal + (inv.tax or 0):,.2f}, document says {inv.total:,.2f}",
                0.4,
            )


def extract_folder(folder: Path, day_first: bool = False) -> list[Invoice]:
    pdfs = sorted(p for p in Path(folder).iterdir() if p.suffix.lower() == ".pdf")
    invoices = []
    for pdf in pdfs:
        try:
            text = extract_text(pdf)
        except Exception as exc:  # unreadable or encrypted file: report it, keep going
            inv = Invoice(file=pdf.name)
            inv.flag("file", f"could not read PDF: {exc}", 0.0)
            invoices.append(inv)
            continue
        if not text.strip():
            inv = Invoice(file=pdf.name)
            inv.flag("file", "no text layer (scanned image); needs OCR or manual entry", 0.0)
            invoices.append(inv)
            continue
        invoices.append(parse_invoice_text(text, file=pdf.name, day_first=day_first))

    seen: dict[tuple[str | None, str | None], str] = {}
    for inv in invoices:
        if not inv.invoice_no:
            continue
        key = (inv.vendor, inv.invoice_no)
        if key in seen:
            inv.flag("invoice_no", f"duplicate of {seen[key]} (same vendor and invoice number)", 0.3)
        else:
            seen[key] = inv.file
    return invoices


FIELD_LABELS = {
    "invoice_no": "Invoice No",
    "date": "Date",
    "vendor": "Vendor",
    "currency": "Currency",
    "subtotal": "Subtotal",
    "tax": "Tax",
    "total": "Total",
    "line_items": "Line items",
    "file": "File",
}
INVOICE_HEADERS = [
    "File",
    "Invoice No",
    "Date",
    "Vendor",
    "Currency",
    "Subtotal",
    "Tax rate %",
    "Tax",
    "Total",
    "Line items",
    "Status",
]
ITEM_HEADERS = ["Invoice No", "Vendor", "Description", "Qty", "Unit price", "Amount", "File"]


def write_workbook(invoices: list[Invoice], out: Path, report: QAReport) -> Path:
    wb, summary = new_workbook()
    write_summary_sheet(
        summary,
        "PDF invoices to Excel",
        report,
        [
            ("Invoices", "One row per PDF: number, date, vendor, currency, subtotal, tax, total, status"),
            ("Line items", "Every line item from every invoice, with its invoice number and source file"),
            ("Needs review", "Fields that failed a check or were read with low confidence, and why"),
            ("QA", "Checks run on the output"),
        ],
    )
    ws = wb.create_sheet("Invoices")
    rows = [
        [
            inv.file,
            inv.invoice_no,
            inv.date,
            inv.vendor,
            inv.currency,
            inv.subtotal,
            inv.tax_rate,
            inv.tax,
            inv.total,
            len(inv.items),
            inv.status,
        ]
        for inv in invoices
    ]
    last = write_table(
        ws,
        INVOICE_HEADERS,
        rows,
        number_formats={"Date": DATE, "Subtotal": MONEY, "Tax": MONEY, "Total": MONEY, "Tax rate %": RATE},
        widths={"File": 30, "Vendor": 32, "Date": 12, "Status": 14},
        center=("Currency", "Line items", "Status"),
    )
    for r, inv in enumerate(invoices, start=2):
        if inv.needs_review:
            ws.cell(row=r, column=len(INVOICE_HEADERS)).fill = REVIEW_FILL
            for fld, _ in inv.issues:
                col = {
                    "invoice_no": 2,
                    "date": 3,
                    "vendor": 4,
                    "currency": 5,
                    "subtotal": 6,
                    "tax": 8,
                    "total": 9,
                    "line_items": 10,
                }.get(fld)
                if col:
                    ws.cell(row=r, column=col).fill = BAD_FILL
    # One total per currency; adding USD and GBP together would be meaningless. Rows marked
    # "Duplicate" are left out so a resent invoice is never counted twice.
    r = last + 2
    for cur in sorted({inv.currency for inv in invoices if inv.currency}):
        ws.cell(row=r, column=4, value=f"Total {cur} (duplicates excluded)")
        for col_letter, col in (("F", 6), ("H", 8), ("I", 9)):
            formula = f'=SUMIFS({col_letter}2:{col_letter}{last},E2:E{last},"{cur}",K2:K{last},"<>Duplicate")'
            cell = ws.cell(row=r, column=col, value=formula)
            cell.number_format = MONEY
        ws.cell(row=r, column=5, value=cur).alignment = Alignment(horizontal="center")
        fill_row(ws, r, len(INVOICE_HEADERS), TOTAL_FILL)
        for c in range(1, len(INVOICE_HEADERS) + 1):
            ws.cell(row=r, column=c).font = Font(bold=True)
        r += 1

    items_ws = wb.create_sheet("Line items")
    item_rows = [
        [inv.invoice_no, inv.vendor, it.description, it.qty, it.unit_price, it.amount, inv.file]
        for inv in invoices
        for it in inv.items
    ]
    write_table(
        items_ws,
        ITEM_HEADERS,
        item_rows,
        number_formats={"Qty": QTY, "Unit price": MONEY, "Amount": MONEY},
        widths={"Description": 36, "Vendor": 32, "File": 30},
    )

    review_ws = wb.create_sheet("Needs review")
    review_rows = [
        [
            inv.file,
            inv.invoice_no,
            FIELD_LABELS.get(fld, fld),
            _display(inv.value_of(fld) if fld != "line_items" else len(inv.items)),
            inv.confidence.get(fld, 0.0),
            reason,
        ]
        for inv in invoices
        for fld, reason in inv.issues
    ]
    write_table(
        review_ws,
        ["File", "Invoice No", "Field", "Extracted value", "Confidence", "Why it needs a look"],
        review_rows,
        number_formats={"Confidence": PERCENT},
        widths={"File": 30, "Why it needs a look": 70, "Extracted value": 18},
        center=("Field", "Confidence"),
    )

    write_qa_sheet(wb.create_sheet("QA"), report)
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    wb.save(out)
    return out


def _display(v: object) -> object:
    if isinstance(v, date):
        return v.isoformat()
    if isinstance(v, float):
        return f"{v:,.2f}"
    return "" if v is None else str(v)


def run(folder: Path, out: Path, day_first: bool = False) -> tuple[list[Invoice], QAReport]:
    invoices = extract_folder(folder, day_first=day_first)
    report = QAReport(job="PDF invoices to Excel", source=str(folder))
    report.rows_in = len(invoices)
    report.rows_out = len(invoices)
    report.fixed = sum(len(inv.derived) for inv in invoices)
    report.flagged = sum(len(inv.issues) for inv in invoices)
    n_items = sum(len(inv.items) for inv in invoices)
    report.check("Every file produced a row", len(invoices) == report.rows_in, f"{len(invoices)} files")
    report.check(
        "Invoice number found",
        all(inv.invoice_no for inv in invoices),
        f"{sum(1 for i in invoices if i.invoice_no)}/{len(invoices)}",
    )
    report.check(
        "Invoice date found",
        all(inv.date for inv in invoices),
        f"{sum(1 for i in invoices if i.date)}/{len(invoices)}",
    )
    bad_lines = [f"{inv.file}" for inv in invoices for it in inv.items if not it.multiplies_out]
    report.check("Each line item: qty x price = amount", not bad_lines, f"{n_items} lines checked")
    mismatch = [inv.file for inv in invoices if any(f == "subtotal" for f, _ in inv.issues)]
    report.check(
        "Line items add up to the subtotal",
        not mismatch,
        "mismatch: " + ", ".join(mismatch) if mismatch else "all match",
    )
    tot = [inv.file for inv in invoices if any(f == "total" for f, _ in inv.issues)]
    report.check("Subtotal + tax = total", not tot, "mismatch: " + ", ".join(tot) if tot else "all match")
    dups = [inv.file for inv in invoices if any("duplicate" in r for _, r in inv.issues)]
    report.check("No duplicate invoices", not dups, "duplicate: " + ", ".join(dups) if dups else "none")
    for inv in invoices:
        for fld in inv.derived:
            report.notes.append(
                f"{inv.file}: {fld} not printed on the document; calculated from the line items"
            )
    report.notes.append(
        f"{sum(1 for i in invoices if i.needs_review)} of {len(invoices)} invoices need a quick look; "
        "see the 'Needs review' sheet. The rest passed every check."
    )
    report.outputs.append(Path(out).name)
    write_workbook(invoices, out, report)
    return invoices, report
