from __future__ import annotations

import json
from pathlib import Path

import pytest

from dataentry.cli import main


def test_invoices_command(tmp_path: Path, samples_in: Path, capsys):
    out = tmp_path / "inv.xlsx"
    assert main(["invoices", str(samples_in / "invoices"), "-o", str(out)]) == 0
    printed = capsys.readouterr().out
    assert "rows in: 10 | rows out: 10" in printed
    assert out.exists() and (tmp_path / "inv_qa.md").exists()
    assert json.loads((tmp_path / "inv_qa.json").read_text())["flagged"] == 4


def test_strict_mode_fails_when_something_needs_review(tmp_path: Path, samples_in: Path):
    code = main(
        ["--strict", "contacts", str(samples_in / "contacts_messy.csv"), "-o", str(tmp_path / "c.xlsx")]
    )
    assert code == 2


def test_listings_and_import_commands(tmp_path: Path, samples_in: Path):
    assert (
        main(["listings", str(samples_in / "listings" / "page-1.html"), "-o", str(tmp_path / "l.xlsx")]) == 0
    )
    assert (tmp_path / "l.csv").exists()
    assert (
        main(
            [
                "import",
                str(samples_in / "client_export.csv"),
                "--mapping",
                str(samples_in / "mapping.yaml"),
                "-o",
                str(tmp_path / "ready.csv"),
            ]
        )
        == 0
    )
    assert (tmp_path / "ready_errors.csv").exists() and (tmp_path / "ready_qa.md").exists()


def test_clear_errors(tmp_path: Path, samples_in: Path, capsys):
    assert main(["invoices", str(tmp_path / "nope"), "-o", str(tmp_path / "x.xlsx")]) == 1
    bad = tmp_path / "bad.yaml"
    bad.write_text("columns: [{name: a, source: A, type: colour}]", encoding="utf-8")
    assert main(["import", str(samples_in / "client_export.csv"), "--mapping", str(bad)]) == 1
    assert "mapping error" in capsys.readouterr().err


def test_version(capsys):
    with pytest.raises(SystemExit):
        main(["--version"])
    assert "1.0.0" in capsys.readouterr().out
