# QA report: Contact list cleanup

Source: `samples/input/contacts_messy.csv`

| Metric | Value |
|---|---|
| Rows in | 36 |
| Rows out | 31 |
| Values fixed automatically | 102 |
| Flagged for review | 8 |
| Checks passed | 5 / 5 |

## Checks

| Check | Result | Detail |
|---|---|---|
| Row accounting: rows in = rows out + merged duplicates | PASS | 36 = 31 + 5 |
| No two output rows share an email | PASS | 31 emails |
| Every email is valid or flagged | PASS | 2 invalid, all on the Needs review sheet |
| Every valid phone is in E.164 format | PASS | 28 phones |
| Every changed email, phone, company, city and country is in the change log | PASS | 102 changes logged, none missing |

## Notes

- 5 duplicate rows merged (same email, or same phone and same name).
- 2 near matches left unmerged on 'Possible duplicates' for a person to decide.

## Files written

- `contacts_clean.xlsx`
- `contacts_clean.csv`
