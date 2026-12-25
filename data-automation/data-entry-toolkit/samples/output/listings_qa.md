# QA report: Web listings to spreadsheet

Source: `samples/input/listings/page-1.html`

| Metric | Value |
|---|---|
| Rows in | 13 |
| Rows out | 12 |
| Values fixed automatically | 11 |
| Flagged for review | 5 |
| Checks passed | 5 / 5 |

## Checks

| Check | Result | Detail |
|---|---|---|
| Followed pagination to the last page | PASS | 3 pages: page-1.html (5), page-2.html (5), page-3.html (3) |
| Every listing has a name | PASS | 12 listings |
| Listings repeated across pages removed | PASS | 1 repeated: Bridgeport Handyman Co. |
| No duplicate rows in the output | PASS | 12 unique |
| Ratings are between 0 and 5 | PASS |  |

## Notes

- 5 listings are missing at least one field; the page did not show it, so the cell is left blank and highlighted rather than guessed.

## Files written

- `listings.xlsx`
- `listings.csv`
