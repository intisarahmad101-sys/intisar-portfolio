# agentkit: a small, inspectable tool-calling agent

A dependency-light agent loop for business automations, where you need to see exactly what the model did and stop it from taking risky actions on its own.

```python
from agentkit import Agent, OpenAICompatibleLLM, ToolRegistry, tool

@tool
def score_lead(employees: int, website_speed_s: float, has_booking: bool) -> dict:
    """Score a lead 0-100 for a website rebuild offer."""
    ...

@tool(side_effect=True)            # needs a human (or a rule) to approve
def send_email(to: str, subject: str, body: str) -> str:
    """Send an email to the lead."""
    ...

agent = Agent(OpenAICompatibleLLM(), ToolRegistry().register(score_lead, send_email),
              system="You qualify B2B leads.", approve=lambda name, args: False)
result = agent.run("Qualify owner@brightside-plumbing.example")
print(result.trace())
```

```
1. company_profile({"domain": "brightside-plumbing.example"}) -> ok [0 ms]
2. score_lead({"employees": 14, "website_speed_s": 6.2, "has_booking": false}) -> ok [0 ms]
3. send_email({...}) -> blocked [0 ms]
4. answer
```

## Features

- **Schemas from type hints.** `int`, `float`, `bool`, `list[str]`, `Literal[...]`, optional and default values become JSON Schema; the docstring becomes the description.
- **Approvals for side effects.** Tools marked `side_effect=True` (send, charge, book) only run when the `approve` callback says yes; otherwise the model is told to ask the user.
- **Errors go back to the model.** Bad arguments, unknown tools and exceptions are returned as tool results so the model can correct itself instead of crashing the run.
- **Step limit and trace.** Every call is recorded with arguments, outcome and timing.
- **Any OpenAI-compatible endpoint:** OpenAI, Azure OpenAI, Groq, Ollama, vLLM. `ScriptedLLM` replays fixed responses for deterministic tests.

## Run

```bash
pip install -e '.[dev]' && pytest -q        # 5 tests, no API key needed
LLM_API_KEY=sk-... python examples/lead_qualifier.py
LLM_BASE_URL=http://localhost:11434/v1 LLM_MODEL=llama3.1:8b python examples/lead_qualifier.py
```
