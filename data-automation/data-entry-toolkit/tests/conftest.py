from __future__ import annotations

from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
SAMPLES_IN = ROOT / "samples" / "input"
SAMPLES_OUT = ROOT / "samples" / "output"


@pytest.fixture
def samples_in() -> Path:
    return SAMPLES_IN


@pytest.fixture(scope="session")
def invoice_batch():
    from dataentry import invoices

    return {inv.file: inv for inv in invoices.extract_folder(SAMPLES_IN / "invoices")}
