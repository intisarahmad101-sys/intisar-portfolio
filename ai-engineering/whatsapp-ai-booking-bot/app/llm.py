"""Pluggable language-model layer.

The assistant only needs two things from a model:

* ``interpret``: turn a free-text message into an intent plus a few slots (date, time, service).
* ``answer``: phrase an FAQ answer *from the knowledge-base passages it is given*.

``RuleBasedProvider`` does both deterministically, so the bot works (and the tests run) with no
API key. ``OpenAICompatibleProvider`` talks to any OpenAI-compatible ``/chat/completions``
endpoint (OpenAI, Azure OpenAI, Groq, Together, a local Ollama or vLLM server, ...). Every call
is validated, and any failure falls back to the rule-based provider, so an outage at the model
vendor never takes the bot down.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from datetime import date, time
from typing import Protocol

import httpx

from .knowledge import FAQ, KnowledgeBase
from .logs import log
from .parsing import normalize, parse_date, parse_time

INTENTS = ("greeting", "book", "reschedule", "cancel", "my_appointments", "human", "faq", "thanks")


@dataclass
class Interpretation:
    intent: str
    date: date | None = None
    time: time | None = None
    service: str | None = None


class LLMProvider(Protocol):
    name: str

    def interpret(self, text: str, today: date) -> Interpretation: ...

    def answer(self, question: str, passages: list[FAQ], business_name: str) -> str | None: ...


_HUMAN = re.compile(
    r"\b(human|agent|real person|a person|someone|staff|receptionist|representative|operator|manager|call me)\b"
)
_RESCHEDULE = re.compile(r"\b(reschedul\w*|move|change|postpone|push back|different time|another time)\b")
_CANCEL = re.compile(r"\b(cancel\w*|call off)\b")
_MINE = re.compile(r"\b(my (appointment|booking|visit)s?|when is my|do i have)\b")
_BOOK = re.compile(r"\b(book\w*|appointment|schedule|reserve|slot|available|availability|come in|see the dentist)\b")
_GREETING = re.compile(r"^(hi|hello|hey|salam|assalam\w*|good (morning|afternoon|evening)|hola|menu|start)\b")
_THANKS = re.compile(r"^(thanks|thank you|thx|great|perfect|awesome|cool)\b")


class RuleBasedProvider:
    """Keyword and pattern rules. Deterministic, instant, free."""

    name = "rules"

    def __init__(self, kb: KnowledgeBase):
        self.kb = kb

    def interpret(self, text: str, today: date) -> Interpretation:
        t = normalize(text)
        service = self.kb.find_service(t)
        found_date, found_time = parse_date(t, today), parse_time(t)
        if _HUMAN.search(t):
            intent = "human"
        elif _MINE.search(t) and not _RESCHEDULE.search(t) and not _CANCEL.search(t):
            intent = "my_appointments"
        elif _RESCHEDULE.search(t) and ("appointment" in t or "booking" in t or found_date or found_time or "it" in t.split()):
            intent = "reschedule"
        elif _CANCEL.search(t) and "policy" not in t:
            intent = "cancel"
        elif _BOOK.search(t) or (service and (found_date or found_time)):
            intent = "book"
        elif _GREETING.search(t) and len(t.split()) <= 4:
            intent = "greeting"
        elif _THANKS.search(t) and len(t.split()) <= 4:
            intent = "thanks"
        else:
            intent = "faq"
        return Interpretation(intent, found_date, found_time, service.name if service else None)

    def answer(self, question: str, passages: list[FAQ], business_name: str) -> str | None:
        return passages[0].answer if passages else None


class OpenAICompatibleProvider:
    """Any OpenAI-compatible chat-completions API, with validation and rule-based fallback."""

    name = "openai-compatible"

    def __init__(
        self,
        kb: KnowledgeBase,
        base_url: str,
        api_key: str,
        model: str,
        timeout: float = 12.0,
        client: httpx.Client | None = None,
    ):
        self.kb = kb
        self.model = model
        self.fallback = RuleBasedProvider(kb)
        self._client = client or httpx.Client(timeout=timeout)
        self._url = base_url.rstrip("/") + "/chat/completions"
        self._headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}

    def _chat(self, messages: list[dict], json_mode: bool) -> str:
        body: dict = {"model": self.model, "messages": messages, "temperature": 0}
        if json_mode:
            body["response_format"] = {"type": "json_object"}
        resp = self._client.post(self._url, json=body, headers=self._headers)
        resp.raise_for_status()
        return resp.json()["choices"][0]["message"]["content"]

    def interpret(self, text: str, today: date) -> Interpretation:
        services = ", ".join(s.name for s in self.kb.services)
        system = (
            "You classify WhatsApp messages sent to a business's booking assistant. "
            f"Today is {today.isoformat()} ({today.strftime('%A')}). Services: {services}. "
            f"Reply with a JSON object only: {{\"intent\": one of {list(INTENTS)}, "
            "\"date\": \"YYYY-MM-DD\" or null, \"time\": \"HH:MM\" (24h) or null, "
            "\"service\": exact service name or null}. Use \"human\" when the person asks for a real person."
        )
        try:
            raw = self._chat([{"role": "system", "content": system}, {"role": "user", "content": text}], True)
            data = json.loads(raw)
            intent = data.get("intent")
            if intent not in INTENTS:
                raise ValueError(f"unknown intent {intent!r}")
            service = data.get("service")
            if service and service not in {s.name for s in self.kb.services}:
                service = None
            return Interpretation(
                intent=intent,
                date=date.fromisoformat(data["date"]) if data.get("date") else None,
                time=time.fromisoformat(data["time"]) if data.get("time") else None,
                service=service,
            )
        except Exception as exc:  # network, HTTP, JSON or schema problem: degrade, don't fail
            log.warning("llm_interpret_fallback", extra={"provider": self.name, "error": type(exc).__name__})
            return self.fallback.interpret(text, today)

    def answer(self, question: str, passages: list[FAQ], business_name: str) -> str | None:
        if not passages:
            return None  # never let the model answer without grounding
        context = "\n".join(f"Q: {p.question}\nA: {p.answer}" for p in passages)
        system = (
            f"You are the WhatsApp assistant for {business_name}. Answer in at most 3 short sentences, "
            "using ONLY the facts below. If they don't answer the question, reply exactly: UNKNOWN\n\n" + context
        )
        try:
            reply = self._chat(
                [{"role": "system", "content": system}, {"role": "user", "content": question}], False
            ).strip()
        except Exception as exc:
            log.warning("llm_answer_fallback", extra={"provider": self.name, "error": type(exc).__name__})
            return self.fallback.answer(question, passages, business_name)
        if not reply or reply.upper().startswith("UNKNOWN"):
            return None
        return reply


def build_provider(kind: str, kb: KnowledgeBase, **kwargs) -> LLMProvider:
    if kind in ("", "rules", "none", "offline"):
        return RuleBasedProvider(kb)
    if kind in ("openai", "openai-compatible", "ollama", "azure", "groq"):
        return OpenAICompatibleProvider(kb, **kwargs)
    raise ValueError(f"Unknown LLM_PROVIDER {kind!r}")
