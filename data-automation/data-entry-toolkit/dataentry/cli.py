"""Command line entry point: ``python -m dataentry <job> ...``.

Every job prints a one-line summary and writes a QA report (Markdown + JSON) next to
its output, so the accuracy of each run is visible without opening the files.
"""

from __future__ import annotations

import argparse
import sys
from collections.abc import Sequence
from pathlib import Path

from . import __version__, contacts, importer, invoices, listings
from .qa import QAReport


def _finish(report: QAReport, qa_base: Path, strict: bool) -> int:
    md, _ = report.write(qa_base)
    print(report.summary_line())
    print(f"QA report: {md}")
    if strict and (report.flagged or not report.all_checks_passed):
        return 2
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="python -m dataentry",
        description="Data entry jobs done by script, then checked: every run writes a QA report.",
    )
    p.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    p.add_argument(
        "--strict",
        action="store_true",
        help="exit with code 2 if anything was flagged for review (useful in scheduled runs)",
    )
    sub = p.add_subparsers(dest="job", required=True)

    inv = sub.add_parser("invoices", help="folder of PDF invoices/receipts -> Excel workbook")
    inv.add_argument("folder", type=Path)
    inv.add_argument("-o", "--out", type=Path, default=Path("output/invoices.xlsx"))
    inv.add_argument("--day-first", action="store_true", help="read 03/04/2026 as 3 April (default: March 4)")

    con = sub.add_parser("contacts", help="messy contact list (CSV/XLSX) -> cleaned workbook + CSV")
    con.add_argument("file", type=Path)
    con.add_argument("-o", "--out", type=Path, default=Path("output/contacts_clean.xlsx"))
    con.add_argument("--csv", type=Path, default=None, help="also write the clean contacts as CSV")

    lst = sub.add_parser("listings", help="listing pages -> CSV + Excel (local files or a live site)")
    lst.add_argument("start", help="first page: a saved .html file, or an https:// URL with --live")
    lst.add_argument("-o", "--out", type=Path, default=Path("output/listings.xlsx"))
    lst.add_argument("--csv", type=Path, default=None)
    lst.add_argument("--max-pages", type=int, default=50)
    lst.add_argument(
        "--live",
        action="store_true",
        help="fetch over HTTP, honoring robots.txt with a delay between requests",
    )
    lst.add_argument("--delay", type=float, default=2.0, help="minimum seconds between live requests")
    lst.add_argument(
        "--user-agent", default="DataEntryToolkit/1.0 (listing export; contact via project page)"
    )

    imp = sub.add_parser(
        "import", help="client export + YAML mapping -> Google Sheets-ready CSV + error report"
    )
    imp.add_argument("file", type=Path)
    imp.add_argument("--mapping", type=Path, required=True)
    imp.add_argument("-o", "--out", type=Path, default=Path("output/import_ready.csv"))
    imp.add_argument("--errors", type=Path, default=None)
    imp.add_argument(
        "--upload-sheet",
        metavar="SPREADSHEET_ID",
        default=None,
        help="also push the rows to Google Sheets (needs gspread and GOOGLE_SERVICE_ACCOUNT_FILE)",
    )
    imp.add_argument("--worksheet", default="Import")
    return p


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    out: Path = args.out
    if args.job == "invoices":
        if not args.folder.is_dir():
            print(f"error: {args.folder} is not a folder", file=sys.stderr)
            return 1
        _, report = invoices.run(args.folder, out, day_first=args.day_first)
        return _finish(report, out.with_name(out.stem + "_qa"), args.strict)
    if args.job == "contacts":
        _, report = contacts.run(args.file, out, args.csv)
        return _finish(report, out.with_name(out.stem + "_qa"), args.strict)
    if args.job == "listings":
        fetcher: listings.Fetcher
        if args.live:
            fetcher = listings.PoliteFetcher(user_agent=args.user_agent, min_delay=args.delay)
        else:
            fetcher = listings.LocalFetcher()
        csv_path = args.csv or out.with_suffix(".csv")
        try:
            _, report = listings.run(args.start, out, csv_path, fetcher=fetcher, max_pages=args.max_pages)
        except listings.RobotsDisallowed as exc:
            print(f"stopped: {exc}", file=sys.stderr)
            return 1
        return _finish(report, out.with_name(out.stem + "_qa"), args.strict)
    if args.job == "import":
        errors = args.errors or out.with_name(out.stem + "_errors.csv")
        upload = (args.upload_sheet, args.worksheet) if args.upload_sheet else None
        try:
            _, report = importer.run(args.file, args.mapping, out, errors, upload=upload)
        except importer.MappingError as exc:
            print(f"mapping error: {exc}", file=sys.stderr)
            return 1
        return _finish(report, out.with_name(out.stem + "_qa"), args.strict)
    return 1  # pragma: no cover - argparse enforces a known job
