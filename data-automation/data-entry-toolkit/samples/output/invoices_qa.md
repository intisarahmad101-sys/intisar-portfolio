# QA report: PDF invoices to Excel

Source: `samples/input/invoices`

| Metric | Value |
|---|---|
| Rows in | 10 |
| Rows out | 10 |
| Values fixed automatically | 1 |
| Flagged for review | 4 |
| Checks passed | 4 / 7 |

## Checks

| Check | Result | Detail |
|---|---|---|
| Every file produced a row | PASS | 10 files |
| Invoice number found | PASS | 10/10 |
| Invoice date found | REVIEW | 9/10 |
| Each line item: qty x price = amount | PASS | 31 lines checked |
| Line items add up to the subtotal | REVIEW | mismatch: summit_it_SIT-4410.pdf |
| Subtotal + tax = total | PASS | all match |
| No duplicate invoices | REVIEW | duplicate: brightline_resend_march.pdf |

## Notes

- quickfix_QF-1177.pdf: subtotal not printed on the document; calculated from the line items
- 4 of 10 invoices need a quick look; see the 'Needs review' sheet. The rest passed every check.

## Files written

- `invoices.xlsx`
