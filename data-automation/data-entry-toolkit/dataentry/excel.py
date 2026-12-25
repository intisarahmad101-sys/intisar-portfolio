"""Small helpers for writing clean, client-ready Excel sheets with openpyxl."""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from typing import Any

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.properties import PageSetupProperties
from openpyxl.worksheet.worksheet import Worksheet

from .qa import QAReport

HEADER_FILL = PatternFill("solid", fgColor="1F3A5F")
HEADER_FONT = Font(bold=True, color="FFFFFF")
TOTAL_FILL = PatternFill("solid", fgColor="E8EEF5")
REVIEW_FILL = PatternFill("solid", fgColor="FFF4CC")
BAD_FILL = PatternFill("solid", fgColor="FBE3E1")
OK_FILL = PatternFill("solid", fgColor="E3F4E8")
THIN = Side(style="thin", color="C9D2DC")
BORDER = Border(bottom=THIN)

MONEY = "#,##0.00"
QTY = "General"  # '#,##0.##' would show '4.' for whole numbers
PERCENT = "0%"
RATE = "0.00"
DATE = "yyyy-mm-dd"


def print_setup(ws: Worksheet, landscape: bool = True) -> None:
    """Print one page wide, header row repeated on every page."""
    ws.page_setup.orientation = "landscape" if landscape else "portrait"
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
    ws.print_options.gridLines = False
    ws.page_margins.left = ws.page_margins.right = 0.4


def new_workbook() -> tuple[Workbook, Worksheet]:
    """A new workbook and its first (summary) sheet."""
    wb = Workbook()
    wb.properties.creator = "Data Entry Toolkit"
    ws = wb.active
    if not isinstance(ws, Worksheet):  # pragma: no cover - a new workbook always has one worksheet
        raise TypeError("new workbook has no worksheet")
    return wb, ws


def write_table(
    ws: Worksheet,
    headers: Sequence[str],
    rows: Iterable[Sequence[Any]],
    number_formats: dict[str, str] | None = None,
    widths: dict[str, int] | None = None,
    center: Sequence[str] = (),
) -> int:
    """Write a header row plus data rows, style them, and return the last data row index."""
    ws.append(list(headers))
    for cell in ws[1]:
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = Alignment(
            vertical="center", horizontal="center" if cell.value in center else "general"
        )
    ws.row_dimensions[1].height = 22
    last = 1
    for row in rows:
        ws.append(list(row))
        last += 1
    number_formats = number_formats or {}
    for idx, name in enumerate(headers, start=1):
        letter = get_column_letter(idx)
        fmt = number_formats.get(name)
        for r in range(2, last + 1):
            cell = ws[f"{letter}{r}"]
            cell.border = BORDER
            if fmt:
                cell.number_format = fmt
            if name in center:
                cell.alignment = Alignment(horizontal="center")
        if widths and name in widths:
            ws.column_dimensions[letter].width = widths[name]
        else:
            longest = max(
                [len(str(name))] + [len(str(ws[f"{letter}{r}"].value or "")) for r in range(2, last + 1)]
            )
            ws.column_dimensions[letter].width = min(max(10, longest + 2), 48)
    ws.freeze_panes = "A2"
    ws.print_title_rows = "1:1"
    print_setup(ws)
    if last > 1:
        ws.auto_filter.ref = f"A1:{get_column_letter(len(headers))}{last}"
    return last


def fill_row(ws: Worksheet, row: int, n_cols: int, fill: PatternFill) -> None:
    for c in range(1, n_cols + 1):
        ws.cell(row=row, column=c).fill = fill


def write_summary_sheet(
    ws: Worksheet, title: str, report: QAReport, guide: Sequence[tuple[str, str]]
) -> None:
    """First sheet of every workbook: what this file is, the headline numbers and a sheet guide."""
    ws.title = "Summary"
    ws.sheet_view.showGridLines = False
    ws["A1"] = title
    ws["A1"].font = Font(bold=True, size=16, color="1F3A5F")
    ws["A2"] = f"Source: {report.source}"
    ws["A2"].font = Font(italic=True, color="5B6573")
    stats: list[tuple[str, int | str]] = [
        ("Rows in", report.rows_in),
        ("Rows out", report.rows_out),
        ("Values fixed automatically", report.fixed),
        ("Items flagged for review", report.flagged),
        ("QA checks passed", f"{report.checks_passed} of {len(report.checks)}"),
    ]
    row = 4
    for label, value in stats:
        ws.cell(row=row, column=1, value=label).font = Font(color="5B6573")
        cell = ws.cell(row=row, column=2, value=value)
        cell.font = Font(bold=True, size=12)
        cell.alignment = Alignment(horizontal="left")
        cell.fill = TOTAL_FILL
        row += 1
    row += 1
    ws.cell(row=row, column=1, value="Sheet").font = HEADER_FONT
    ws.cell(row=row, column=2, value="What it contains").font = HEADER_FONT
    ws.cell(row=row, column=1).fill = HEADER_FILL
    ws.cell(row=row, column=2).fill = HEADER_FILL
    for name, desc in guide:
        row += 1
        ws.cell(row=row, column=1, value=name).font = Font(bold=True)
        ws.cell(row=row, column=2, value=desc)
        ws.cell(row=row, column=1).border = BORDER
        ws.cell(row=row, column=2).border = BORDER
    row += 2
    ws.cell(row=row, column=1, value="All data in this sample file is fictional.").font = Font(
        italic=True, color="5B6573"
    )
    ws.column_dimensions["A"].width = 30
    ws.column_dimensions["B"].width = 78
    print_setup(ws, landscape=False)


def write_qa_sheet(ws: Worksheet, report: QAReport) -> None:
    """Add the QA summary and checks to a sheet so the workbook carries its own audit trail."""
    ws.title = "QA"
    ws.append(["QA summary", ""])
    ws["A1"].font = Font(bold=True, size=13)
    for label, value in [
        ("Rows in", report.rows_in),
        ("Rows out", report.rows_out),
        ("Values fixed automatically", report.fixed),
        ("Flagged for review", report.flagged),
        ("Checks passed", f"{report.checks_passed} / {len(report.checks)}"),
    ]:
        ws.append([label, value])
    ws.append([])
    ws.append(["Check", "Result", "Detail"])
    for cell in ws[ws.max_row]:  # style the header row just written, not the blank row above it
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
    for c in report.checks:
        ws.append([c.name, "PASS" if c.passed else "REVIEW", c.detail])
        ws.cell(row=ws.max_row, column=2).fill = OK_FILL if c.passed else REVIEW_FILL
    # Wide enough that no check name is cut off by the Result column.
    longest = max([len("Values fixed automatically")] + [len(c.name) for c in report.checks])
    ws.column_dimensions["A"].width = min(longest + 2, 90)
    ws.column_dimensions["B"].width = 12
    ws.column_dimensions["C"].width = 80
    print_setup(ws)
