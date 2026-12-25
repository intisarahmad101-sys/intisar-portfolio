"""Read CSV/XLSX into rows of dicts and write CSV the way spreadsheet tools expect it."""

from __future__ import annotations

import csv
from collections.abc import Iterable, Sequence
from pathlib import Path

from openpyxl import load_workbook


def read_rows(path: Path, sheet: str | None = None) -> tuple[list[str], list[dict[str, str]]]:
    """Return (headers, rows). Every value comes back as a string ('' for empty cells)."""
    path = Path(path)
    if path.suffix.lower() in {".xlsx", ".xlsm"}:
        wb = load_workbook(path, read_only=True, data_only=True)
        ws = wb[sheet] if sheet else wb.worksheets[0]
        it = ws.iter_rows(values_only=True)
        headers = [str(h).strip() if h is not None else "" for h in next(it, [])]
        rows = []
        for values in it:
            if values is None or all(v is None or str(v).strip() == "" for v in values):
                continue
            rows.append({h: ("" if v is None else str(v)) for h, v in zip(headers, values, strict=False)})
        wb.close()
        return headers, rows
    with path.open(newline="", encoding="utf-8-sig") as fh:
        reader = csv.DictReader(fh)
        headers = [h.strip() for h in (reader.fieldnames or [])]
        rows = []
        for raw in reader:
            row = {h.strip(): (v if v is not None else "") for h, v in raw.items() if h is not None}
            if all(str(v).strip() == "" for v in row.values()):
                continue
            rows.append(row)
        return headers, rows


def write_csv(path: Path, headers: Sequence[str], rows: Iterable[Sequence[object]]) -> Path:
    """UTF-8 CSV with a header row; opens cleanly in Excel and imports cleanly into Google Sheets."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(list(headers))
        for row in rows:
            w.writerow(["" if v is None else v for v in row])
    return path
