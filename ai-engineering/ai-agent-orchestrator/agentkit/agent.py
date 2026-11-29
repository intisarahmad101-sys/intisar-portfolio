"""A small, inspectable tool-calling agent loop with step limits, approvals and a trace."""
from __future__ import annotations

import json
import time
from dataclasses import dataclass, field
from typing import Callable

from .llm import LLM
from .tools import ToolRegistry


@dataclass
class Step:
    kind: str  # "tool" | "blocked" | "final"
    name: str = ""
    args: dict = field(default_factory=dict)
    ok: bool = True
    output: str = ""
    ms: int = 0


@dataclass
class AgentResult:
    answer: str
    steps: list[Step]
    stopped: str  # "final" | "max_steps"

    def trace(self) -> str:
        lines = []
        for i, s in enumerate(self.steps, 1):
            if s.kind == "final":
                lines.append(f"{i}. answer")
            else:
                mark = "ok" if s.ok else ("blocked" if s.kind == "blocked" else "error")
                lines.append(f"{i}. {s.name}({json.dumps(s.args)}) -> {mark} [{s.ms} ms]")
        return "\n".join(lines)


class Agent:
    def __init__(self, llm: LLM, tools: ToolRegistry, system: str, max_steps: int = 8,
                 approve: Callable[[str, dict], bool] | None = None):
        self.llm, self.tools, self.system, self.max_steps = llm, tools, system, max_steps
        self.approve = approve or (lambda name, args: False)

    def run(self, task: str) -> AgentResult:
        messages: list[dict] = [{"role": "system", "content": self.system}, {"role": "user", "content": task}]
        steps: list[Step] = []
        for _ in range(self.max_steps):
            msg = self.llm.chat(messages, self.tools.specs())
            calls = msg.get("tool_calls") or []
            messages.append({"role": "assistant", "content": msg.get("content"), **({"tool_calls": calls} if calls else {})})
            if not calls:
                steps.append(Step("final", output=msg.get("content") or ""))
                return AgentResult(msg.get("content") or "", steps, "final")
            for c in calls:
                name = c["function"]["name"]
                raw = c["function"].get("arguments") or "{}"
                args = json.loads(raw) if isinstance(raw, str) else raw
                t = self.tools.tools.get(name)
                t0 = time.perf_counter()
                if t and t.side_effect and not self.approve(name, args):
                    ok, out, kind = False, f"Not approved: {name} needs a human to approve it. Ask the user or finish without it.", "blocked"
                else:
                    (ok, out), kind = self.tools.run(name, args), "tool"
                steps.append(Step(kind, name, args, ok, out, int((time.perf_counter() - t0) * 1000)))
                messages.append({"role": "tool", "tool_call_id": c.get("id", name), "content": out})
        return AgentResult("Stopped: step limit reached before a final answer.", steps, "max_steps")
