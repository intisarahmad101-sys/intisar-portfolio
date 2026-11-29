import json
from typing import Literal

from agentkit import Agent, ScriptedLLM, ToolRegistry, tool


@tool
def add(a: int, b: int = 1) -> int:
    """Add two integers."""
    return a + b


@tool
def pick(colour: Literal["red", "blue"], tags: list[str] | None = None) -> str:
    """Pick a colour."""
    return colour


@tool(side_effect=True)
def refund(order_id: str, amount: float) -> str:
    """Refund an order."""
    return f"refunded {amount}"


def call(name, args, id_="c1"):
    return {"role": "assistant", "content": None, "tool_calls": [{"id": id_, "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}]}


def test_schema_generated_from_type_hints():
    p = add.spec()["function"]["parameters"]
    assert p["properties"]["a"] == {"type": "integer"} and p["required"] == ["a"]
    assert p["properties"]["b"]["default"] == 1
    q = pick.parameters["properties"]
    assert q["colour"] == {"type": "string", "enum": ["red", "blue"]}
    assert q["tags"]["type"] == "array"


def test_loop_runs_tool_then_answers():
    llm = ScriptedLLM([call("add", {"a": 2, "b": 3}), {"role": "assistant", "content": "The sum is 5."}])
    res = Agent(llm, ToolRegistry().register(add), "be helpful").run("2+3?")
    assert res.answer == "The sum is 5." and res.stopped == "final"
    assert res.steps[0].output == "5"
    assert llm.seen[1][-1] == {"role": "tool", "tool_call_id": "c1", "content": "5"}


def test_tool_errors_are_returned_to_model():
    llm = ScriptedLLM([call("add", {"a": 1, "zzz": 2}), call("nope", {}), {"role": "assistant", "content": "done"}])
    res = Agent(llm, ToolRegistry().register(add), "s").run("t")
    assert not res.steps[0].ok and "Unknown argument" in res.steps[0].output
    assert "no tool named 'nope'" in res.steps[1].output


def test_side_effect_tools_need_approval():
    script = [call("refund", {"order_id": "A1", "amount": 20}), {"role": "assistant", "content": "ok"}]
    blocked = Agent(ScriptedLLM(list(script)), ToolRegistry().register(refund), "s").run("refund A1")
    assert blocked.steps[0].kind == "blocked" and "Not approved" in blocked.steps[0].output
    allowed = Agent(ScriptedLLM(list(script)), ToolRegistry().register(refund), "s", approve=lambda n, a: a["amount"] <= 50).run("refund A1")
    assert allowed.steps[0].ok and allowed.steps[0].output == "refunded 20"


def test_step_limit():
    llm = ScriptedLLM([call("add", {"a": i}) for i in range(10)])
    res = Agent(llm, ToolRegistry().register(add), "s", max_steps=3).run("loop")
    assert res.stopped == "max_steps" and len(res.steps) == 3
    assert "add" in res.trace()
