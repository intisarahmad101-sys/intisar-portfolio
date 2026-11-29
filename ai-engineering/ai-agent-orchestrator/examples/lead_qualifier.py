"""Example: qualify an inbound lead and draft a reply. Needs LLM_API_KEY (or LLM_BASE_URL for Ollama)."""
from typing import Literal

from agentkit import Agent, OpenAICompatibleLLM, ToolRegistry, tool

CRM = {"brightside-plumbing.example": {"employees": 14, "website_speed_s": 6.2, "has_booking": False}}


@tool
def company_profile(domain: str) -> dict:
    """Look up a company's size and website facts in the CRM by domain."""
    return CRM.get(domain, {"error": f"{domain} not in CRM"})


@tool
def score_lead(employees: int, website_speed_s: float, has_booking: bool) -> dict:
    """Score a lead 0-100 for a website rebuild offer."""
    s = min(employees, 50) + (25 if website_speed_s > 4 else 0) + (25 if not has_booking else 0)
    return {"score": min(s, 100), "tier": "hot" if s >= 60 else "warm" if s >= 35 else "cold"}


@tool(side_effect=True)
def send_email(to: str, subject: str, body: str, tone: Literal["friendly", "formal"] = "friendly") -> str:
    """Send an email to the lead."""
    return f"sent to {to}"


if __name__ == "__main__":
    agent = Agent(OpenAICompatibleLLM(), ToolRegistry().register(company_profile, score_lead, send_email),
                  system="You qualify B2B leads. Use tools, then summarise the score and a 3-line email draft.",
                  approve=lambda name, args: input(f"Approve {name} {args}? [y/N] ").lower() == "y")
    res = agent.run("New form lead from owner@brightside-plumbing.example. Qualify and draft a reply.")
    print(res.trace(), "\n\n", res.answer)
