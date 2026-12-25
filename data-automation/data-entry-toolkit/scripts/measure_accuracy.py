"""Print the accuracy table (measured against tests/expected/) for the README."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from tests.accuracy import markdown_table, measure_all  # noqa: E402

if __name__ == "__main__":
    print(markdown_table(measure_all()))
