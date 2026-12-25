"""Accuracy against hand-made answer keys, and a guard that the README shows the real numbers."""

from __future__ import annotations

from tests.accuracy import ROOT, markdown_table, measure_all


def test_every_metric_is_perfect_except_known_flagged_date():
    metrics = {m.what: m for m in measure_all()}
    header = metrics["Header fields read correctly (number, date, vendor, currency, subtotal, tax, total)"]
    assert (header.correct, header.total) == (69, 70)  # the UK 03/04 date, which is flagged
    for m in metrics.values():
        if m is not header:
            assert m.correct == m.total, f"{m.job}: {m.what} = {m.text}"


def test_no_wrong_value_passes_silently():
    flagged = next(m for m in measure_all() if m.what.startswith("Fields read wrong that were flagged"))
    assert flagged.correct == flagged.total


def test_readme_accuracy_table_is_current():
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    assert markdown_table(measure_all()) in readme
