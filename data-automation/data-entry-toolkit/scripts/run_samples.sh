#!/usr/bin/env bash
# Re-run all four jobs on the sample inputs and refresh samples/output/.
set -euo pipefail
cd "$(dirname "$0")/.."
python -m dataentry invoices samples/input/invoices -o samples/output/invoices.xlsx
python -m dataentry contacts samples/input/contacts_messy.csv -o samples/output/contacts_clean.xlsx \
  --csv samples/output/contacts_clean.csv
python -m dataentry listings samples/input/listings/page-1.html -o samples/output/listings.xlsx \
  --csv samples/output/listings.csv
python -m dataentry import samples/input/client_export.csv --mapping samples/input/mapping.yaml \
  -o samples/output/import_ready.csv --errors samples/output/import_errors.csv
