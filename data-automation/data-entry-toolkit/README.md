# Data Entry Toolkit: PDF invoices, contact cleanup, web listings and Sheets imports

![Before and after: a messy contact list turned into a clean Excel workbook, with the QA summary](docs/cover.png)

I do data entry by building a small, tested script for the job, running it on the client's files and then checking the output, instead of copying and pasting row by row. This folder has four jobs I'm often asked for, each as one command with real sample input and the output it produces:

1. **PDF invoices and receipts to Excel**
2. **Messy contact list cleanup** (CSV or Excel)
3. **Web listings to a spreadsheet** (business directories, product pages)
4. **Client export to a Google Sheets-ready import**, driven by a column mapping

Every run writes a **QA report**, and anything the script is not sure about goes on a **Needs review** list, so the accuracy of each delivery is visible instead of assumed.

All data in this folder is fictional: the vendors, businesses and people are made up, emails use `example.com`/`.org`/`.net`, and phone numbers come from ranges reserved for fiction and testing (US 555-01xx, UK 020 7946 0xxx, AU 0491 570 xxx).

## The problem

Manual data entry is slow, and it fails quietly:

- A typo in an invoice total or a swapped day and month goes straight into the books, and nobody notices until a reconciliation weeks later.
- The same customer ends up in the CRM three times with three spellings, while two different people who share an office phone get merged into one.
- Copying listings by hand from 30 pages takes a day, and by page 20 fields are being skipped.
- Imports fail halfway because one row has "forty-nine" in a number column or a date like 2026-02-31.

## The solution

| Need | How it's handled |
|---|---|
| Speed without losing accuracy | The script does the repetitive part; a person only looks at what was flagged. On the sample invoices that's 4 cells instead of 10 documents. |
| No silent errors | Values are cross-checked: line items must multiply out and add up to the subtotal, subtotal + tax must equal the total, dates must exist, emails and phone numbers must be valid. A value that fails is flagged, never guessed. |
| Know exactly what changed | The contact cleanup writes a change log with the source row, field, before value, after value and the rule applied, for every edit. |
| Safe de-duplication | Records merge only on clear evidence (same email, or same phone and same name). Near matches go to a "Possible duplicates" sheet with a Merge / Keep both dropdown. |
| Files that open cleanly | Styled headers, frozen header row, filters, number and date formats, print setup, and a Summary sheet first. CSVs are UTF-8 and import into Google Sheets without dates or phone numbers being mangled. |
| Repeatable | The same command gives the same result next month, so recurring jobs (weekly invoices, monthly list updates) cost minutes. |

## What a client gets

For every job:

- **The cleaned or extracted file** in the format asked for (Excel, CSV or straight into a Google Sheet).
- **A QA report** (Markdown and JSON, also inside the workbook): rows in, rows out, values fixed, items flagged, and each check with PASS or REVIEW.
- **A Needs review list** with the reason for each item, so the client (or I) can settle the doubtful cases in minutes.
- **A change log** for cleanup jobs, so any edit can be traced back to the original row.
- **A clear turnaround estimate up front**, after I have seen a sample of the real files (see the example below).

I don't promise a fixed accuracy figure on files I haven't seen. What I do promise is that every check is run, and anything that fails a check is shown, not hidden.

## How it works

```mermaid
flowchart LR
  IN["Client files<br/>PDFs · CSV/XLSX · web pages · exports"] --> RUN["Script for the job<br/>extract · clean · map"]
  RUN --> CHK{"Checks<br/>totals add up · valid email/phone<br/>dates exist · duplicates · required fields"}
  CHK -- pass --> OUT["Clean file<br/>Excel / CSV / Google Sheet"]
  CHK -- fail or unsure --> REV["Needs review list<br/>with the reason"]
  REV --> HUMAN["Person checks the flagged items"] --> OUT
  RUN --> LOG["Change log + QA report"]
  LOG --> OUT
```

## The four jobs

### 1. PDF invoices and receipts to Excel

![10 PDF invoices in three layouts extracted into an Excel sheet, with 4 items on the Needs review sheet](docs/invoices.png)

**Input:** `samples/input/invoices/`: 10 PDFs in three layouts (classic US invoice, modern A4 invoice, narrow till receipt), in USD and GBP. Four of them have a real problem planted: a resent duplicate, a missing date, a UK date that could be read two ways, and line items that don't add up to the printed subtotal.

**Output:** [`samples/output/invoices.xlsx`](samples/output/invoices.xlsx) with sheets **Summary**, **Invoices** (one row per PDF, with a total per currency that leaves out duplicates), **Line items** (all 31 lines), **Needs review** and **QA**. QA report: [`invoices_qa.md`](samples/output/invoices_qa.md).

```bash
python -m dataentry invoices samples/input/invoices -o output/invoices.xlsx
# [PDF invoices to Excel] rows in: 10 | rows out: 10 | fixed: 1 | flagged for review: 4 | checks passed: 4/7
```

The three REVIEW checks in that line are the planted problems being caught. Use `--day-first` for files from countries that write the day first. Scanned PDFs with no text layer are reported as such (they need OCR first) instead of producing empty rows.

### 2. Messy contact list cleanup

![Change log listing every edited value, and the possible duplicates sheet with a decision dropdown](docs/changelog.png)

**Input:** [`samples/input/contacts_messy.csv`](samples/input/contacts_messy.csv): 36 rows with ALL CAPS and lower-case names, "Last, First" names, names split across columns in some rows and not others, emails with spaces, commas, ".con" and "@@", phone numbers in six formats from three countries, "USA / U.S. / United States", and duplicates.

**Output:** [`samples/output/contacts_clean.xlsx`](samples/output/contacts_clean.xlsx) (Summary, Clean contacts, Change log, Possible duplicates, Needs review, QA) and [`contacts_clean.csv`](samples/output/contacts_clean.csv).

```bash
python -m dataentry contacts samples/input/contacts_messy.csv -o output/contacts_clean.xlsx --csv output/contacts_clean.csv
# [Contact list cleanup] rows in: 36 | rows out: 31 | fixed: 102 | flagged for review: 8 | checks passed: 5/5
```

What it does: fixes name casing (keeping O'Brien, McKenzie, Murphy-Hayes, van der Berg), converts phones to E.164 using each row's country, repairs obvious email typos and flags the rest, standardizes countries and cities, then merges 5 true duplicates. Two pairs are left for a person: two colleagues sharing an office line, and "Samuel Green" / "Sam Green" with different emails.

### 3. Web listings to a spreadsheet

**Input:** `samples/input/listings/page-1.html` to `page-3.html`: a saved, fictional business directory with pagination, a listing that appears on two pages, and listings with no phone, address, website or rating.

**Output:** [`samples/output/listings.xlsx`](samples/output/listings.xlsx) (Summary, Listings, Missing fields, Pages, QA) and [`listings.csv`](samples/output/listings.csv).

```bash
python -m dataentry listings samples/input/listings/page-1.html -o output/listings.xlsx
# [Web listings to spreadsheet] rows in: 13 | rows out: 12 | fixed: 11 | flagged for review: 5 | checks passed: 5/5
```

The parser is driven by a small set of CSS selectors, so a new site means a new selector set, not new code. Missing fields stay blank and highlighted; they are never filled in from guesswork. For live sites there is a polite mode (`--live`): it reads robots.txt and refuses disallowed pages, honors `Crawl-delay`, waits at least 2 seconds between requests, sends a clear User-Agent and stops at a page limit. I only use it on sites whose terms allow it; the tests never touch the network.

### 4. Client export to a Google Sheets-ready import

![Import-ready CSV with clean values, and the error report listing the row, column and problem for each rejected value](docs/import.png)

**Input:** [`samples/input/client_export.csv`](samples/input/client_export.csv) (an export from a signup form) and [`samples/input/mapping.yaml`](samples/input/mapping.yaml), which says, for each target column, which source column feeds it, its type (text, name, email, phone, date, number, yes/no, choice) and whether it is required.

**Output:** [`import_ready.csv`](samples/output/import_ready.csv) (7 rows ready) and [`import_errors.csv`](samples/output/import_errors.csv) (8 problems: 5 rows held back because a required value is missing or invalid, plus 3 warnings: a date that could be read two ways, and two optional cells left blank because their values were not valid).

```bash
python -m dataentry import samples/input/client_export.csv --mapping samples/input/mapping.yaml \
  -o output/import_ready.csv --errors output/import_errors.csv
# [Mapped import (Google Sheets-ready)] rows in: 12 | rows out: 7 | fixed: 41 | flagged for review: 8 | checks passed: 5/5
```

Google Sheets details handled for you: dates are written as `YYYY-MM-DD` so they parse in any locale, booleans as `TRUE`/`FALSE`, phone numbers as `+1 206-555-0119` (a bare `+12065550119` gets turned into a number and loses its plus sign), and any text starting with `=`, `+`, `-` or `@` is prefixed with an apostrophe so it can't run as a formula. Row numbers in the error report match the line numbers in the source file (the header is row 1).

Optional direct upload: `--upload-sheet <SPREADSHEET_ID> --worksheet Import` writes the rows into a Google Sheet. It needs `pip install gspread` and a service account key file whose path is in `GOOGLE_SERVICE_ACCOUNT_FILE`; no credentials are stored in this repository.

## How accuracy is checked

1. **Checks inside every run.** Each command runs its own checks on the output (totals add up, rows in = rows out + merged + held back, every changed value is in the change log, dates are ISO, ratings are 0 to 5, and so on) and writes them to the QA report. `--strict` makes the command exit with code 2 if anything was flagged, for scheduled runs.
2. **Needs review instead of guessing.** Low-confidence values (an ambiguous date, an assumed currency, a total that doesn't match) are flagged with a confidence score and a plain-language reason.
3. **Spot checks.** Before delivery I open the workbook and compare a sample of rows against the source documents, starting with every flagged item.
4. **Measured against an answer key.** For the samples in this folder I keyed the correct values by hand (`tests/expected/`) and a test compares every job against them. The table below is produced by `python scripts/measure_accuracy.py`, and a test fails if the README and the measurement ever disagree.

| Job | What was measured | Result |
|---|---|---|
| Invoices | Header fields read correctly (number, date, vendor, currency, subtotal, tax, total) | 69 / 70 |
| Invoices | Fields read wrong that were flagged for review (not passed silently) | 1 / 1 |
| Invoices | Line-item cells read correctly (description, qty, unit price, amount) | 124 / 124 |
| Invoices | Invoices that needed a person, and were flagged | 4 / 4 |
| Invoices | Clean invoices left unflagged (no false alarms) | 6 / 6 |
| Contacts | Names split and cased correctly | 36 / 36 |
| Contacts | Emails repaired or correctly marked invalid/missing | 36 / 36 |
| Contacts | Phones converted to E.164 or correctly rejected | 36 / 36 |
| Contacts | True duplicates merged | 5 / 5 |
| Contacts | Look-alike pairs of different people kept apart (shared phone or company) | 4 / 4 |
| Contacts | Merges that were correct (wrong merges would lose a real contact) | 5 / 5 |
| Contacts | Uncertain pairs left for a person to decide | 1 / 1 |
| Listings | Listings captured across all pages | 12 / 12 |
| Listings | Output rows that are unique listings (repeat across pages removed) | 12 / 12 |
| Listings | Cells correct (missing fields left blank, not guessed) | 96 / 96 |
| Import | Rows correctly sent to the sheet or held back with a reason | 12 / 12 |
| Import | Spot-checked converted values correct | 18 / 18 |

The one header field read wrong is the UK invoice dated 03/04/2026: the vendor meant 3 April, the default US reading gives March 4, and the date is on the Needs review sheet for exactly that reason. These samples were built to cover common problems, so the numbers show the checks working on known cases. They are not a guarantee for files I haven't seen, which is why every real job gets its own QA report and review list.

## Turnaround example

An example of how I would plan a job like "extract about 400 supplier invoices into Excel". This is a planning example, not a past project:

1. **Sample first.** The client sends 20 representative PDFs. I run them, set up any new layouts, and send back the workbook and QA report for the client to confirm the columns.
2. **Full run.** The remaining files go through the same command. The QA report shows how many were clean and how many were flagged.
3. **Review.** I check every flagged item against the PDF and spot-check a sample of the clean rows.
4. **Delivery.** Workbook, QA report and a short note on anything the client needs to decide (for example, a resent duplicate).

The estimate I give after step 1 depends on how many different layouts and how much flagged data the sample shows.

## Run it

Requires Python 3.12 (3.11 works too).

```bash
cd data-automation/data-entry-toolkit
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt

scripts/run_samples.sh            # run all four jobs on the samples into samples/output/
python -m dataentry --help        # every command and option

pytest -q                         # 125 tests
pytest -q --cov                   # coverage: 97% of dataentry/
ruff check . && ruff format --check . && mypy
```

Rebuilding the samples and images (optional): `python scripts/make_samples.py` writes the sample PDFs, CSVs and HTML pages; `python scripts/render_docs.py` draws the images in `docs/` from the real outputs (needs Playwright and poppler).

## Project layout

```
dataentry/
  invoices.py     PDF text -> fields with confidence, cross-checks, Excel workbook
  contacts.py     name/email/phone/country cleanup, duplicate detection, change log
  listings.py     selector-driven listing parser, pagination, polite live fetcher
  importer.py     YAML column mapping, type conversion and validation, Sheets-ready CSV, optional upload
  qa.py           the QA report every job writes (Markdown + JSON)
  excel.py        workbook styling: headers, formats, filters, print setup, Summary and QA sheets
  parsing.py      dates, money, yes/no and name casing
  tableio.py      CSV/XLSX in, UTF-8 CSV out
  cli.py          python -m dataentry <job>
samples/input/    fictional source files for each job
samples/output/   what the commands produce (kept in sync by a test)
tests/            pytest suite, plus hand-keyed answer keys in tests/expected/
scripts/          sample builders, accuracy table, README images
```

## Stack

Python 3.12, pdfplumber, openpyxl, phonenumbers, RapidFuzz, Beautiful Soup, PyYAML, requests; pytest, pytest-cov, Ruff, mypy (strict); reportlab for the sample PDFs; Playwright for the README images.
