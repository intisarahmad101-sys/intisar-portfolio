"""Turn plain Python functions into LLM tools with JSON Schema generated from type hints."""
from __future__ import annotations

import inspect
import json
import types
import typing
from dataclasses import dataclass, field
from typing import Any, Callable, Literal, get_args, get_origin

_PY2JSON = {str: "string", int: "integer", float: "number", bool: "boolean", dict: "object", list: "array"}


def _schema_for(tp: Any) -> dict:
    origin = get_origin(tp)
    if origin is Literal:
        vals = list(get_args(tp))
        return {"type": _PY2JSON.get(type(vals[0]), "string"), "enum": vals}
    if origin in (list, typing.List):
        (inner,) = get_args(tp) or (str,)
        return {"type": "array", "items": _schema_for(inner)}
    if origin in (typing.Union, types.UnionType):
        args = [a for a in get_args(tp) if a is not type(None)]
        return _schema_for(args[0])
    return {"type": _PY2JSON.get(tp, "string")}


@dataclass
class Tool:
    name: str
    description: str
    fn: Callable[..., Any]
    parameters: dict
    side_effect: bool = False

    def spec(self) -> dict:
        return {"type": "function", "function": {"name": self.name, "description": self.description, "parameters": self.parameters}}

    def call(self, args: dict) -> Any:
        sig = inspect.signature(self.fn)
        unknown = set(args) - set(sig.parameters)
        if unknown:
            raise ValueError(f"Unknown argument(s): {', '.join(sorted(unknown))}")
        bound = sig.bind(**args)
        return self.fn(*bound.args, **bound.kwargs)


def tool(fn: Callable | None = None, *, side_effect: bool = False):
    """Decorator. The docstring's first paragraph becomes the description; `side_effect=True`
    marks tools (send email, charge card, book) that need approval before they run."""

    def wrap(f: Callable) -> Tool:
        hints = typing.get_type_hints(f)
        props, required = {}, []
        for name, p in inspect.signature(f).parameters.items():
            props[name] = _schema_for(hints.get(name, str))
            if p.default is inspect.Parameter.empty:
                required.append(name)
            else:
                props[name]["default"] = p.default
        desc = (inspect.getdoc(f) or f.__name__).split("\n\n")[0]
        return Tool(f.__name__, desc, f, {"type": "object", "properties": props, "required": required}, side_effect)

    return wrap(fn) if fn else wrap


@dataclass
class ToolRegistry:
    tools: dict[str, Tool] = field(default_factory=dict)

    def register(self, *ts: Tool) -> "ToolRegistry":
        for t in ts:
            self.tools[t.name] = t
        return self

    def specs(self) -> list[dict]:
        return [t.spec() for t in self.tools.values()]

    def run(self, name: str, raw_args: str | dict) -> tuple[bool, str]:
        """Execute a tool call; always returns text for the model, never raises."""
        t = self.tools.get(name)
        if not t:
            return False, f"Error: no tool named '{name}'. Available: {', '.join(self.tools)}."
        try:
            args = json.loads(raw_args) if isinstance(raw_args, str) else raw_args
            out = t.call(args or {})
            return True, out if isinstance(out, str) else json.dumps(out, default=str)
        except Exception as e:  # tool failures go back to the model so it can retry
            return False, f"Error in {name}: {e}"
