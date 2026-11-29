"""LLM adapters. Each returns an OpenAI-style assistant message dict."""
from __future__ import annotations

import os
from typing import Protocol

import httpx


class LLM(Protocol):
    def chat(self, messages: list[dict], tools: list[dict]) -> dict: ...


class OpenAICompatibleLLM:
    """OpenAI, Azure OpenAI, Groq, Together, Ollama, vLLM: anything serving /chat/completions."""

    def __init__(self, model: str | None = None, base_url: str | None = None, api_key: str | None = None, timeout: float = 60):
        self.model = model or os.getenv("LLM_MODEL", "gpt-4o-mini")
        self.base_url = (base_url or os.getenv("LLM_BASE_URL", "https://api.openai.com/v1")).rstrip("/")
        self.api_key = api_key or os.getenv("LLM_API_KEY", "")
        self.timeout = timeout
        self.usage = {"prompt_tokens": 0, "completion_tokens": 0}

    def chat(self, messages: list[dict], tools: list[dict]) -> dict:
        r = httpx.post(
            f"{self.base_url}/chat/completions",
            headers={"Authorization": f"Bearer {self.api_key}"} if self.api_key else {},
            json={"model": self.model, "messages": messages, "tools": tools or None, "temperature": 0},
            timeout=self.timeout,
        )
        r.raise_for_status()
        data = r.json()
        for k in self.usage:
            self.usage[k] += data.get("usage", {}).get(k, 0)
        return data["choices"][0]["message"]


class ScriptedLLM:
    """Deterministic stand-in for tests and demos: replays a list of assistant messages."""

    def __init__(self, script: list[dict]):
        self.script = list(script)
        self.seen: list[list[dict]] = []

    def chat(self, messages: list[dict], tools: list[dict]) -> dict:
        self.seen.append([dict(m) for m in messages])
        if not self.script:
            return {"role": "assistant", "content": "(script finished)"}
        return self.script.pop(0)
