"""Answer generation with citations. Works with OpenAI-compatible APIs (OpenAI, Azure OpenAI,
Ollama, vLLM), the Anthropic Messages API, or a no-LLM extractive fallback."""
from __future__ import annotations

import os
import re

import httpx

from .chunking import Chunk
from .retrieval import tokenize

SYSTEM = (
    "You answer questions using only the numbered sources provided. "
    "Cite every claim with its source number like [1]. "
    "If the sources do not contain the answer, say you don't know."
)


def build_prompt(question: str, hits: list[tuple[Chunk, float]]) -> str:
    sources = "\n\n".join(f"[{i}] ({c.doc_id}) {c.text}" for i, (c, _) in enumerate(hits, 1))
    return f"Sources:\n{sources}\n\nQuestion: {question}\nAnswer with citations:"


def extractive_answer(question: str, hits: list[tuple[Chunk, float]], max_sentences: int = 2) -> str:
    """Pick the sentences that share the most terms with the question. No model needed."""
    if not hits:
        return "I don't know: no indexed document covers this question."
    q = set(tokenize(question))
    scored = []
    for i, (c, _) in enumerate(hits, 1):
        for s in re.split(r"(?<=[.!?])\s+", c.text):
            overlap = len(q & set(tokenize(s)))
            if overlap:
                scored.append((overlap, -i, s.strip(), i))
    if not scored:
        return "I don't know: the closest documents don't answer this question."
    scored.sort(reverse=True)
    picked = sorted(scored[:max_sentences], key=lambda x: -x[1])
    return " ".join(f"{s} [{i}]" for _, _, s, i in picked)


class Generator:
    def __init__(self) -> None:
        self.provider = os.getenv("LLM_PROVIDER", "extractive")  # openai | anthropic | extractive
        self.model = os.getenv("LLM_MODEL", "gpt-4o-mini")
        self.base_url = os.getenv("LLM_BASE_URL", "https://api.openai.com/v1")
        self.api_key = os.getenv("LLM_API_KEY", "")
        self.timeout = float(os.getenv("LLM_TIMEOUT", "30"))

    def answer(self, question: str, hits: list[tuple[Chunk, float]]) -> str:
        if self.provider == "extractive" or not hits:
            return extractive_answer(question, hits)
        prompt = build_prompt(question, hits)
        if self.provider == "anthropic":
            r = httpx.post(
                "https://api.anthropic.com/v1/messages",
                headers={"x-api-key": self.api_key, "anthropic-version": "2023-06-01"},
                json={"model": self.model, "max_tokens": 600, "system": SYSTEM, "messages": [{"role": "user", "content": prompt}]},
                timeout=self.timeout,
            )
            r.raise_for_status()
            return "".join(b.get("text", "") for b in r.json()["content"])
        r = httpx.post(
            f"{self.base_url.rstrip('/')}/chat/completions",
            headers={"Authorization": f"Bearer {self.api_key}"} if self.api_key else {},
            json={"model": self.model, "temperature": 0.1, "messages": [{"role": "system", "content": SYSTEM}, {"role": "user", "content": prompt}]},
            timeout=self.timeout,
        )
        r.raise_for_status()
        return r.json()["choices"][0]["message"]["content"]
