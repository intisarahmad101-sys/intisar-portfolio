# QA report: Mapped import (Google Sheets-ready)

Source: `samples/input/client_export.csv`

| Metric | Value |
|---|---|
| Rows in | 12 |
| Rows out | 7 |
| Values fixed automatically | 41 |
| Flagged for review | 8 |
| Checks passed | 5 / 5 |

## Checks

| Check | Result | Detail |
|---|---|---|
| Every target column has a source column | PASS | 9 columns mapped |
| Row accounting: rows in = ready + held back | PASS | 12 = 7 + 5 |
| Required fields filled in every ready row | PASS | full_name, email, signup_date, plan |
| Dates written as YYYY-MM-DD | PASS |  |
| Header row matches the template | PASS | full_name, email, phone, signup_date, plan, monthly_fee_usd, marketing_opt_in, notes, import_batch |

## Notes

- Rows held back (fix and re-run): 5, 6, 7, 10, 13. Each reason is in import_errors.csv.

## Files written

- `import_ready.csv`
- `import_errors.csv`
