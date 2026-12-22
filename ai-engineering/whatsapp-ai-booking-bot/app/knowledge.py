"""Small FAQ knowledge base with BM25 ranking. No external services needed."""

from __future__ import annotations

import json
import math
import re
from collections import Counter
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

STOPWORDS = set(
    "a an and are at be can do does for from how i in is it me my of on or our please the to we what when "
    "where which who will with you your yours have has any there this that".split()
)


def tokenize(text: str) -> list[str]:
    tokens = re.findall(r"[a-z0-9]+", text.lower())
    out = []
    for tok in tokens:
        if tok in STOPWORDS:
            continue
        if len(tok) > 4 and tok.endswith("s"):
            tok = tok[:-1]  # light stemming: "hours" -> "hour", "insurances" -> "insurance"
        out.append(tok)
    return out


@dataclass(frozen=True)
class FAQ:
    question: str
    answer: str
    tags: tuple[str, ...] = ()


@dataclass(frozen=True)
class Service:
    name: str
    minutes: int
    price: str
    aliases: tuple[str, ...] = ()


@dataclass
class KnowledgeBase:
    business_name: str
    faqs: list[FAQ]
    services: list[Service]
    closed_dates: list[date] = field(default_factory=list)
    _docs: list[list[str]] = field(default_factory=list, repr=False)
    _df: Counter = field(default_factory=Counter, repr=False)
    _avg_len: float = 1.0

    def __post_init__(self) -> None:
        self._docs = [tokenize(f"{f.question} {f.question} {' '.join(f.tags)} {f.answer}") for f in self.faqs]
        self._df = Counter(tok for doc in self._docs for tok in set(doc))
        self._avg_len = sum(map(len, self._docs)) / max(len(self._docs), 1) or 1.0

    @classmethod
    def load(cls, path: str | Path) -> "KnowledgeBase":
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        return cls.from_dict(data)

    @classmethod
    def from_dict(cls, data: dict) -> "KnowledgeBase":
        return cls(
            business_name=data["business"]["name"],
            faqs=[FAQ(f["q"], f["a"], tuple(f.get("tags", []))) for f in data.get("faqs", [])],
            services=[
                Service(s["name"], int(s.get("minutes", 30)), s.get("price", ""), tuple(s.get("aliases", [])))
                for s in data.get("services", [])
            ],
            closed_dates=[date.fromisoformat(d) for d in data["business"].get("closed_dates", [])],
        )

    def search(self, query: str, k: int = 3, k1: float = 1.4, b: float = 0.75) -> list[tuple[float, FAQ]]:
        terms = tokenize(query)
        n = len(self._docs)
        scored = []
        for doc, faq in zip(self._docs, self.faqs):
            tf = Counter(doc)
            score = 0.0
            for term in terms:
                if term not in tf:
                    continue
                idf = math.log(1 + (n - self._df[term] + 0.5) / (self._df[term] + 0.5))
                score += idf * tf[term] * (k1 + 1) / (tf[term] + k1 * (1 - b + b * len(doc) / self._avg_len))
            if score > 0:
                scored.append((score, faq))
        scored.sort(key=lambda pair: pair[0], reverse=True)
        return scored[:k]

    def find_service(self, text: str) -> Service | None:
        lowered = text.lower()
        for service in self.services:
            for name in (service.name, *service.aliases):
                if re.search(r"\b" + re.escape(name.lower()) + r"s?\b", lowered):
                    return service
        return None

    def service_menu(self) -> str:
        return "\n".join(f"• {s.name} ({s.minutes} min, {s.price})" for s in self.services)
