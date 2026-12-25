"""Render the README images in docs/ from the real sample inputs and outputs.

Needs Playwright with a Chromium-based browser (set CHROME_PATH to use an installed Chrome)
and poppler's pdftoppm for the invoice preview. Run from the project folder:

    python scripts/render_docs.py
"""

from __future__ import annotations

import base64
import csv
import html
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from openpyxl import load_workbook  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

from dataentry import contacts  # noqa: E402
from dataentry.tableio import read_rows  # noqa: E402

IN = ROOT / "samples" / "input"
OUT = ROOT / "samples" / "output"
DOCS = ROOT / "docs"

CSS = """
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: Inter, 'DejaVu Sans', sans-serif; background: #F3F5F8; color: #1B2430; }
.page { padding: 44px 52px; }
h1 { font-size: 34px; font-weight: 700; letter-spacing: -0.02em; color: #12253F; }
.sub { font-size: 17px; color: #5B6573; margin-top: 6px; text-wrap: balance; }
.row { display: flex; gap: 28px; align-items: stretch; margin-top: 28px; }
.panel { background: #fff; border-radius: 14px; box-shadow: 0 2px 10px rgba(18,37,63,.08);
         overflow: hidden; display: flex; flex-direction: column; }
.panel h2 { font-size: 15px; font-weight: 600; padding: 14px 18px; border-bottom: 1px solid #E4E8EE;
            display: flex; justify-content: space-between; align-items: center; }
.tag { font-size: 12px; font-weight: 600; padding: 3px 9px; border-radius: 999px; }
.tag.bad { background: #FBE3E1; color: #A3261B; }
.tag.good { background: #DDF2E3; color: #1D6B3A; }
.tag.info { background: #E3ECF7; color: #1F3A5F; }
table { border-collapse: collapse; width: 100%; }
.csv td, .csv th { font-family: 'DejaVu Sans Mono', monospace; font-size: 11.5px; padding: 7px 8px;
                   border-bottom: 1px solid #EEF1F4; text-align: left; white-space: nowrap; }
.csv th { color: #5B6573; font-weight: 600; background: #FAFBFC; }
.csv td.bad { background: #FDECEA; color: #A3261B; }
.csv td.dup { background: #FFF1D6; color: #8A5A00; }
.dupnote { display: block; font-size: 10px; color: #8A5A00; }
.xl { font-family: Carlito, Calibri, 'DejaVu Sans', sans-serif; font-size: 14px; }
.xl th.col { background: #F1F3F5; color: #6B7480; font-weight: 400; font-size: 12px; padding: 3px; text-align: center;
             border: 1px solid #DDE1E6; }
.xl td.rn { background: #F1F3F5; color: #6B7480; font-size: 12px; text-align: center; width: 30px;
            border: 1px solid #DDE1E6; }
.xl th.h { background: #1F3A5F; color: #fff; font-weight: 700; padding: 6px 9px; text-align: left;
           border: 1px solid #1F3A5F; white-space: nowrap; }
.xl td { padding: 5px 9px; border: 1px solid #E3E7EC; white-space: nowrap; }
.xl td.fix { background: #E3F4E8; }
.xl td.rev { background: #FFF4CC; }
.xl td.bad { background: #FBE3E1; }
.xl td.num { text-align: right; font-variant-numeric: tabular-nums; }
.xl td.c { text-align: center; }
.xl tr.tot td { background: #E8EEF5; font-weight: 700; }
.tabs { display: flex; gap: 2px; padding: 0 10px; background: #F1F3F5; border-top: 1px solid #DDE1E6; margin-top: auto; }
.tabs span { font-family: Carlito, sans-serif; font-size: 13px; padding: 6px 14px; color: #4A5260; }
.tabs span.on { background: #fff; color: #1D6B3A; font-weight: 700; border-bottom: 3px solid #1D6B3A; }
.arrow { display: flex; align-items: center; justify-content: center; font-size: 38px; color: #1F3A5F; width: 24px; }
.cards { display: flex; gap: 18px; margin-top: 30px; }
.card { flex: 1; background: #fff; border-radius: 14px; padding: 24px 22px;
        box-shadow: 0 2px 10px rgba(18,37,63,.08); }
.card .n { font-size: 30px; font-weight: 700; color: #12253F; letter-spacing: -0.02em; }
.card .l { font-size: 13.5px; color: #5B6573; margin-top: 4px; }
.card.ok .n { color: #1D6B3A; }
.card.warn .n { color: #9A6B00; }
.foot { margin-top: 18px; font-size: 13px; color: #7A8492; }
.legend { display: flex; gap: 16px; font-size: 12.5px; color: #5B6573; padding: 10px 18px; border-top: 1px solid #E4E8EE; }
.sw { display: inline-block; width: 12px; height: 12px; border-radius: 3px; vertical-align: -1px; margin-right: 6px; }
.cover .xl { font-size: 13.5px; } .cover .xl td, .cover .xl th.h { padding: 5px 7px; }
/* the After table has fewer rows than Before (duplicates merged): taller rows keep the panels level */
.cover > .panel:last-child .xl td, .cover > .panel:last-child .xl th.h { padding: 8px 7px; }
.pdf img { display: block; width: 100%; }
"""


def esc(v: object) -> str:
    return html.escape("" if v is None else str(v))


def page(body: str, width: int, height: int) -> str:
    return (
        f"<!doctype html><html><head><meta charset='utf-8'><style>{CSS}"
        f"body{{width:{width}px;height:{height}px;overflow:hidden}}</style></head>"
        f"<body><div class='page'>{body}</div></body></html>"
    )


def shoot(markup: str, out: Path, width: int, height: int) -> None:
    with sync_playwright() as p:
        kwargs = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}
        browser = p.chromium.launch(**kwargs)
        pg = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
        pg.set_content(markup, wait_until="networkidle")
        pg.screenshot(path=str(out), full_page=False)
        browser.close()
    print(f"wrote {out.relative_to(ROOT)} ({out.stat().st_size // 1024} KB)")


def excel_table(headers: list[str], rows: list[list[tuple[str, str]]], start_row: int = 1) -> str:
    """rows: list of [(text, css_class)]."""
    letters = "ABCDEFGHIJKLMNOP"
    out = ["<table class='xl'><tr><th class='col'></th>"]
    out += [f"<th class='col'>{letters[i]}</th>" for i in range(len(headers))]
    out.append(f"</tr><tr><td class='rn'>{start_row}</td>")
    out += [f"<th class='h'>{esc(h)}</th>" for h in headers]
    out.append("</tr>")
    for i, row in enumerate(rows, start=start_row + 1):
        cls_row = " class='tot'" if row and row[0][1] == "tot" else ""
        out.append(f"<tr{cls_row}><td class='rn'>{i}</td>")
        out += [f"<td class='{c}'>{esc(t)}</td>" for t, c in row]
        out.append("</tr>")
    out.append("</table>")
    return "".join(out)


def tabs(names: list[str], active: str) -> str:
    return (
        "<div class='tabs'>"
        + "".join(f"<span class='{'on' if n == active else ''}'>{esc(n)}</span>" for n in names)
        + "</div>"
    )


# ----------------------------------------------------------------------------- cover

COVER_ROWS = [2, 4, 5, 7, 9, 12, 13, 14, 15, 16, 17, 20, 23, 24, 34]


def cover() -> None:
    _, raw_rows = read_rows(IN / "contacts_messy.csv")
    result = contacts.clean_contacts(IN / "contacts_messy.csv")
    changed = {(ch.row, ch.field) for ch in result.changes}
    dup_of = {
        ch.row: ch.after.replace("merged into row ", "") for ch in result.changes if ch.field == "(whole row)"
    }
    by_row = {i: r for i, r in enumerate(raw_rows, start=2)}
    status = {r: c for c in result.contacts for r in c.source_rows}

    before = [
        "<table class='csv'><tr><th>#</th><th>Name</th><th>Email</th><th>Phone</th><th>Company</th></tr>"
    ]
    for r in COVER_ROWS:
        raw = by_row[r]
        if r in dup_of:
            cells = [
                (raw["Name"], "dup"),
                (raw["Email"] or "(blank)", "dup"),
                (raw["Phone"], "dup"),
                (raw["Company"], "dup"),
            ]
            label = f"{r} <span class='dupnote'>dup of {dup_of[r]}</span>"
        else:
            c = status[r]
            split = (r, "First name") in changed or (r, "Last name") in changed
            name = raw["Name"] or f"{raw['First']} | {raw['Last']}"
            cells = [
                (name, "bad" if (r, "Name") in changed or split else ""),
                (
                    raw["Email"] or "(blank)",
                    "bad" if (r, "Email") in changed or c.email_status in ("invalid", "missing") else "",
                ),
                (raw["Phone"], "bad" if c.phone_status != "valid" else ""),
                (raw["Company"], "bad" if (r, "Company") in changed else ""),
            ]
            label = str(r)
        before.append(
            f"<tr><td>{label}</td>"
            + "".join(f"<td class='{cls}'>{esc(v)}</td>" for v, cls in cells)
            + "</tr>"
        )
    before.append("</table>")

    after_rows = []
    for c in result.contacts:
        if c.source_rows[0] not in COVER_ROWS:
            continue
        rows = set(c.source_rows)
        name_fixed = any((r, f) in changed for r in rows for f in ("Name", "First name", "Last name"))
        email_cls = (
            "bad"
            if c.email_status == "invalid"
            else ("fix" if any((r, "Email") in changed for r in rows) else "")
        )
        after_rows.append(
            [
                (c.full_name, "fix" if name_fixed else ""),
                (c.email, email_cls),
                (c.phone, "fix" if c.phone_status == "valid" else "rev"),
                (c.company, "fix" if any((r, "Company") in changed for r in rows) else ""),
                (", ".join(map(str, c.source_rows)), "c fix" if len(c.source_rows) > 1 else "c"),
            ]
        )
    after = excel_table(["Full name", "Email", "Phone (E.164)", "Company", "Rows"], after_rows)

    merged = result.merged
    qa = json.loads((OUT / "contacts_clean_qa.json").read_text(encoding="utf-8"))
    body = f"""
<h1>Data entry, done by script and checked</h1>
<div class='sub'>Messy contact list in, clean spreadsheet out, with every change logged and anything doubtful
flagged for a person. Same approach for PDF invoices, web listings and Google Sheets imports.</div>
<div class='row cover'>
  <div class='panel' style='flex:1.08'>
    <h2>Before: contacts_messy.csv <span class='tag bad'>{result.rows_in} rows, mixed formats</span></h2>
    {"".join(before)}
    <div class='legend' style='margin-top:auto'>
      <span><span class='sw' style='background:#FDECEA'></span>wrong format, typo or invalid</span>
      <span><span class='sw' style='background:#FFF1D6'></span>duplicate row</span>
    </div>
  </div>
  <div class='arrow'>&rarr;</div>
  <div class='panel' style='flex:0.94'>
    <h2>After: contacts_clean.xlsx <span class='tag good'>{len(result.contacts)} unique contacts</span></h2>
    {after}
    <div class='legend'>
      <span><span class='sw' style='background:#E3F4E8'></span>fixed automatically</span>
      <span><span class='sw' style='background:#FFF4CC'></span>left for review</span>
      <span><span class='sw' style='background:#FBE3E1'></span>invalid, flagged</span>
    </div>
    {
        tabs(
            ["Summary", "Clean contacts", "Change log", "Possible duplicates", "Needs review", "QA"],
            "Clean contacts",
        )
    }
  </div>
</div>
<div class='cards'>
  <div class='card'><div class='n'>{result.rows_in} &rarr; {
        len(result.contacts)
    }</div><div class='l'>rows in, rows out</div></div>
  <div class='card ok'><div class='n'>{
        len(result.changes)
    }</div><div class='l'>values fixed, each in the change log</div></div>
  <div class='card ok'><div class='n'>{
        merged
    }</div><div class='l'>duplicates merged (same email, or same phone + name)</div></div>
  <div class='card warn'><div class='n'>{sum(len(c.issues) for c in result.contacts)} + {
        len(result.possible_duplicates)
    }</div>
       <div class='l'>bad values + near matches left for a person</div></div>
  <div class='card ok'><div class='n'>{qa["checks_passed"]} / {
        len(qa["checks"])
    }</div><div class='l'>QA checks passed on the output</div></div>
</div>
<div class='foot'>Sample run on the fictional data in samples/input. Emails use example.com; phone numbers are
from ranges reserved for fiction.</div>
"""
    shoot(page(body, 1600, 1000), DOCS / "cover.png", 1600, 1000)


# ----------------------------------------------------------------------------- invoices


def pdf_preview(pdf: Path, dpi: int = 150, height: int = 620) -> str:
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(
            [
                "pdftoppm",
                "-r",
                str(dpi),
                "-png",
                "-singlefile",
                "-y",
                "0",
                "-H",
                str(height),
                "-W",
                "2000",
                str(pdf),
                f"{tmp}/p",
            ],
            check=True,
        )
        data = Path(f"{tmp}/p.png").read_bytes()
    return "data:image/png;base64," + base64.b64encode(data).decode()


def invoices_img() -> None:
    wb = load_workbook(OUT / "invoices.xlsx")
    ws = wb["Invoices"]
    rows = []
    for r in range(2, ws.max_row + 1):
        vals = [ws.cell(row=r, column=c).value for c in range(1, 12)]
        if vals[0] is None and vals[3] is None:
            continue
        status = vals[10] or ""
        if vals[0] is None:  # currency total row
            rows.append([("", "tot"), (vals[3], ""), (vals[4], "c"), ("", ""), ("", ""), ("", "")])
            continue
        date_v = vals[2].date().isoformat() if vals[2] else ""
        bad_date = vals[2] is None or vals[1] == "HV-0392"
        rows.append(
            [
                (vals[1], "bad" if status == "Duplicate" else ""),
                (date_v, "bad" if bad_date else ""),
                (vals[3], ""),
                (vals[4], "c"),
                (f"{vals[8]:,.2f}", "num"),
                (status, "c" if status == "OK" else "c rev"),
            ]
        )
    # currency totals are formulas; show the values Excel calculates
    totals: dict[str, float] = {}
    for r in range(2, ws.max_row + 1):
        cur, total, status = (
            ws.cell(row=r, column=5).value,
            ws.cell(row=r, column=9).value,
            ws.cell(row=r, column=11).value,
        )
        if ws.cell(row=r, column=1).value and status != "Duplicate":
            totals[cur] = totals.get(cur, 0.0) + float(total)
    rows = [
        row
        if row[0][1] != "tot"
        else [
            ("", "tot"),
            ("", ""),
            (row[1][0], ""),
            (row[2][0], "c"),
            (f"{totals[row[2][0]]:,.2f}", "num"),
            ("", ""),
        ]
        for row in rows
    ]
    sheet = excel_table(["Invoice No", "Date", "Vendor", "Cur.", "Total", "Status"], rows)

    statuses = [
        ws.cell(row=r, column=11).value for r in range(2, ws.max_row + 1) if ws.cell(row=r, column=1).value
    ]
    n_ok = statuses.count("OK")
    n_flag = len(statuses) - n_ok
    rv = wb["Needs review"]
    review = [
        [
            (rv.cell(row=r, column=1).value, ""),
            (rv.cell(row=r, column=3).value, "c"),
            (rv.cell(row=r, column=6).value, ""),
        ]
        for r in range(2, rv.max_row + 1)
    ]
    review_tbl = excel_table(["File", "Field", "Why it needs a look"], review)

    body = f"""
<h1>PDF invoices and receipts to Excel</h1>
<div class='sub'>10 PDFs in three different layouts. Every field is checked: line items must multiply out, add up to
the subtotal, and subtotal + tax must equal the total.</div>
<div class='row' style='height:720px'>
  <div class='panel pdf' style='width:470px'>
    <h2>Input: morning_ritual_R-55821.pdf <span class='tag info'>1 of 10 PDFs</span></h2>
    <img src='{pdf_preview(IN / "invoices" / "morning_ritual_R-55821.pdf")}'>
    <div class='legend' style='margin-top:auto'>Other samples: a classic invoice, a modern A4 invoice,
      a resent duplicate, one with no date, one whose items do not add up.</div>
  </div>
  <div class='arrow'>&rarr;</div>
  <div style='flex:1; display:flex; flex-direction:column; gap:22px'>
    <div class='panel'>
      <h2>invoices.xlsx: Invoices sheet <span class='tag good'>{n_ok} clean, {n_flag} flagged</span></h2>
      {sheet}
      {tabs(["Summary", "Invoices", "Line items", "Needs review", "QA"], "Invoices")}
    </div>
    <div class='panel'>
      <h2>Needs review sheet <span class='tag bad'>a person checks {rv.max_row - 1} cells, not {len(statuses)} invoices</span></h2>
      {review_tbl}
    </div>
  </div>
</div>
"""
    shoot(page(body, 1600, 1000), DOCS / "invoices.png", 1600, 1000)


# ----------------------------------------------------------------------------- change log


def changelog_img() -> None:
    wb = load_workbook(OUT / "contacts_clean.xlsx")
    log = wb["Change log"]
    wanted = {"Name", "Email", "Phone", "(whole row)", "City"}
    rows = []
    for r in range(2, log.max_row + 1):
        vals = [log.cell(row=r, column=c).value for c in range(1, 6)]
        if vals[1] in wanted and len(rows) < 17:
            rows.append([(vals[0], "c"), (vals[1], ""), (vals[2], "bad"), (vals[3], "fix"), (vals[4], "")])
    log_tbl = excel_table(["Row", "Field", "Before", "After", "Rule"], rows)
    dup = wb["Possible duplicates"]
    drows = [
        [(dup.cell(row=r, column=c).value, "c" if c in (1, 2, 5) else "") for c in range(1, 7)]
        + [("Merge / Keep both \u25be", "c rev")]
        for r in range(2, dup.max_row + 1)
    ]
    dup_tbl = excel_table(["Row A", "Row B", "Name A", "Name B", "Match %", "Why", "Decision"], drows)
    body = f"""
<h1>Every change is logged. Nothing doubtful is merged.</h1>
<div class='sub'>The change log lists each edited value with its source row, before, after and the rule applied.
Near matches go to a review sheet with a dropdown instead of being merged by guesswork.</div>
<div class='row' style='flex-direction:column; gap:22px; margin-top:24px'>
  <div class='panel'>
    <h2>contacts_clean.xlsx: Change log <span class='tag info'>first 17 of {log.max_row - 1} changes</span></h2>
    {log_tbl}
    {tabs(["Summary", "Clean contacts", "Change log", "Possible duplicates", "Needs review", "QA"], "Change log")}
  </div>
  <div class='panel'>
    <h2>Possible duplicates <span class='tag bad'>a person decides</span></h2>
    {dup_tbl}
  </div>
</div>
"""
    shoot(page(body, 1600, 1000), DOCS / "changelog.png", 1600, 1000)


# ----------------------------------------------------------------------------- import


def import_img() -> None:
    with (OUT / "import_ready.csv").open(encoding="utf-8") as fh:
        ready = list(csv.reader(fh))
    with (OUT / "import_errors.csv").open(encoding="utf-8") as fh:
        errors = list(csv.reader(fh))
    ready_rows = [
        [
            (v, "c" if h in ("marketing_opt_in", "plan") else ("num" if h == "monthly_fee_usd" else ""))
            for h, v in zip(ready[0], row, strict=True)
            if h not in ("notes", "import_batch")
        ]
        for row in ready[1:]
    ]
    ready_tbl = excel_table([h for h in ready[0] if h not in ("notes", "import_batch")], ready_rows)
    err_rows = [
        [
            (r[0], "c"),
            (r[1], ""),
            (r[2] or "(blank)", "bad" if r[4] == "rejected" else "rev"),
            (r[3], ""),
            (r[4], "c bad" if r[4] == "rejected" else "c rev"),
        ]
        for r in errors[1:]
    ]
    err_tbl = excel_table(errors[0], err_rows)
    body = f"""
<h1>Client export to a Google Sheets-ready import</h1>
<div class='sub'>A YAML mapping says which column goes where and what type it is. Rows that would break the
import are held back with the exact reason; everything else is converted to clean, consistent values.</div>
<div class='row' style='flex-direction:column; gap:22px; margin-top:24px'>
  <div class='panel'>
    <h2>import_ready.csv <span class='tag good'>{len(ready) - 1} of 12 rows ready</span></h2>
    {ready_tbl}
  </div>
  <div class='panel'>
    <h2>import_errors.csv <span class='tag bad'>which row, which column, what to fix</span></h2>
    {err_tbl}
  </div>
</div>
"""
    shoot(page(body, 1600, 850), DOCS / "import.png", 1600, 850)


if __name__ == "__main__":
    DOCS.mkdir(exist_ok=True)
    cover()
    invoices_img()
    changelog_img()
    import_img()
