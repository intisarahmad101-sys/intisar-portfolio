"""QA report shared by every job.

Each job fills one ``QAReport``: how many rows went in and came out, how many values
were fixed, how many need a person to look at them, and a list of named checks that
passed or failed. The report is printed as a one-line summary, written as Markdown
(easy to read on GitHub or attach to a delivery) and as JSON (easy to diff between runs).
"""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any


@dataclass
class Check:
    name: str
    passed: bool
    detail: str = ""


@dataclass
class QAReport:
    job: str
    source: str
    rows_in: int = 0
    rows_out: int = 0
    fixed: int = 0
    flagged: int = 0
    checks: list[Check] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    outputs: list[str] = field(default_factory=list)

    def check(self, name: str, passed: bool, detail: str = "") -> bool:
        self.checks.append(Check(name, bool(passed), detail))
        return bool(passed)

    @property
    def checks_passed(self) -> int:
        return sum(1 for c in self.checks if c.passed)

    @property
    def all_checks_passed(self) -> bool:
        return all(c.passed for c in self.checks)

    def summary_line(self) -> str:
        return (
            f"[{self.job}] rows in: {self.rows_in} | rows out: {self.rows_out} | "
            f"fixed: {self.fixed} | flagged for review: {self.flagged} | "
            f"checks passed: {self.checks_passed}/{len(self.checks)}"
        )

    def to_markdown(self) -> str:
        lines = [
            f"# QA report: {self.job}",
            "",
            f"Source: `{self.source}`",
            "",
            "| Metric | Value |",
            "|---|---|",
            f"| Rows in | {self.rows_in} |",
            f"| Rows out | {self.rows_out} |",
            f"| Values fixed automatically | {self.fixed} |",
            f"| Flagged for review | {self.flagged} |",
            f"| Checks passed | {self.checks_passed} / {len(self.checks)} |",
            "",
            "## Checks",
            "",
            "| Check | Result | Detail |",
            "|---|---|---|",
        ]
        for c in self.checks:
            detail = c.detail.replace("|", "\\|")
            lines.append(f"| {c.name} | {'PASS' if c.passed else 'REVIEW'} | {detail} |")
        if self.notes:
            lines += ["", "## Notes", ""]
            lines += [f"- {n}" for n in self.notes]
        if self.outputs:
            lines += ["", "## Files written", ""]
            lines += [f"- `{o}`" for o in self.outputs]
        return "\n".join(lines) + "\n"

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["checks_passed"] = self.checks_passed
        return data

    def write(self, base: Path) -> tuple[Path, Path]:
        """Write ``<base>.md`` and ``<base>.json``; return both paths."""
        base = Path(base)
        base.parent.mkdir(parents=True, exist_ok=True)
        md, js = base.with_suffix(".md"), base.with_suffix(".json")
        md.write_text(self.to_markdown(), encoding="utf-8")
        js.write_text(json.dumps(self.to_dict(), indent=2) + "\n", encoding="utf-8")
        return md, js
