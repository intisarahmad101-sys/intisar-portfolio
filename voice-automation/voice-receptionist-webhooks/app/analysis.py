"""Post-call analysis: summary, outcome and an explainable lead score.

Scoring is rule-based on purpose: every point has a stated reason, so the team (and the
client) can see *why* a call was rated hot, and the rules can be tuned per business.
A model can be plugged in for the summary text via the ``Summarizer`` protocol; the
outcome and score never depend on it.
"""

from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field
from datetime import datetime
from typing import Protocol

import httpx

from .config import Business
from .logs import log

CALLER_PREFIXES = ("user", "customer", "caller", "human")
HIGH_INTENT = ("quote", "price", "how much", "estimate", "today", "asap", "as soon as", "urgent",
               "emergency", "replace", "new tires", "book", "appointment", "schedule")
NEGATIVE = ("wrong number", "not interested", "stop calling", "just browsing", "spam", "remove me",
            "do not call", "already fixed")


@dataclass
class CallAnalysis:
    outcome: str  # booked | transferred | message_taken | info_only | abandoned
    caller_name: str | None
    service: str | None
    booked_reference: str | None = None
    booked_start: str | None = None
    message_urgency: str | None = None
    transferred_to: str | None = None
    estimated_value: float = 0.0


@dataclass
class LeadScore:
    score: int
    grade: str
    reasons: list[str] = field(default_factory=list)


def caller_lines(transcript: str) -> list[str]:
    lines = []
    for raw in transcript.splitlines():
        if ":" not in raw:
            continue
        speaker, text = raw.split(":", 1)
        if speaker.strip().lower() in CALLER_PREFIXES:
            lines.append(text.strip())
    return lines


def detect_service(business: Business, text: str) -> str | None:
    lowered = f" {text.lower()} "
    for service in business.services:
        for kw in (service.name.lower(), *service.keywords):
            if re.search(r"(?<![a-z])" + re.escape(kw) + r"(?![a-z])", lowered):
                return service.name
    return None


def analyse(business: Business, transcript: str, events: list[dict]) -> CallAnalysis:
    said = " ".join(caller_lines(transcript))
    analysis = CallAnalysis(outcome="info_only", caller_name=None, service=detect_service(business, said))
    for ev in events:
        args, result = ev["args"], ev["result"]
        if args.get("name") and not analysis.caller_name:
            analysis.caller_name = str(args["name"]).strip()
        if not result.get("ok"):
            continue
        if ev["tool"] == "book_appointment":
            analysis.outcome = "booked"
            analysis.booked_reference = result.get("reference")
            analysis.booked_start = result.get("start")
            analysis.service = result.get("service") or analysis.service
        elif ev["tool"] == "transfer" and result.get("action") == "transfer" and analysis.outcome != "booked":
            analysis.outcome = "transferred"
            analysis.transferred_to = result.get("department")
        elif ev["tool"] == "take_message" and analysis.outcome not in ("booked", "transferred"):
            analysis.outcome = "message_taken"
            analysis.message_urgency = args.get("urgency", "normal")
    if analysis.outcome == "info_only" and len(said.split()) < 4:
        analysis.outcome = "abandoned"
    svc = business.service(analysis.service)
    analysis.estimated_value = svc.value if svc else 0.0
    return analysis


def score_lead(analysis: CallAnalysis, transcript: str, duration_s: float | None, has_phone: bool) -> LeadScore:
    said = " ".join(caller_lines(transcript)).lower()
    points, reasons = 10, ["Base score for an answered inbound call (+10)"]

    def add(delta: int, why: str) -> None:
        nonlocal points
        points += delta
        reasons.append(f"{why} ({'+' if delta >= 0 else ''}{delta})")

    if analysis.outcome == "booked":
        add(45, "Booked an appointment")
    elif analysis.outcome == "transferred":
        add(20, f"Asked for and was transferred to {analysis.transferred_to or 'the team'}")
    elif analysis.outcome == "message_taken":
        add(18 if analysis.message_urgency == "high" else 8, f"Left a {analysis.message_urgency or 'normal'}-urgency message")
    if analysis.service:
        add(10, f"Asked about a specific service: {analysis.service}")
    hits = [kw for kw in HIGH_INTENT if kw in said]
    if hits:
        add(min(20, 5 * len(hits)), "Buying signals: " + ", ".join(hits[:4]))
    if analysis.caller_name and has_phone:
        add(10, "Gave name and a callback number")
    if duration_s is not None:
        if duration_s >= 60:
            add(5, "Stayed on the line over a minute")
        elif duration_s < 15:
            add(-15, "Very short call")
    negatives = [kw for kw in NEGATIVE if kw in said]
    if negatives:
        add(-40, "Negative signal: " + ", ".join(negatives[:2]))
    score = max(0, min(100, points))
    grade = "hot" if score >= 70 else "warm" if score >= 40 else "cold"
    return LeadScore(score, grade, reasons)


def outcome_sentence(a: CallAnalysis) -> str:
    if a.outcome == "booked":
        when = a.booked_start or ""
        try:
            when = datetime.fromisoformat(when).strftime("%a %d %b %Y, %I:%M %p")
        except ValueError:
            pass
        return f"Booked {a.service or 'an appointment'} for {when} (ref {a.booked_reference})."
    if a.outcome == "transferred":
        return f"Transferred to {(a.transferred_to or 'the team').replace('_', ' ')}."
    if a.outcome == "message_taken":
        return f"Left a {a.message_urgency}-urgency message for a callback."
    if a.outcome == "abandoned":
        return "Caller hung up before saying what they needed."
    return "Caller asked questions; nothing was booked."


class Summarizer(Protocol):
    def summarize(self, transcript: str, analysis: CallAnalysis, score: LeadScore) -> str: ...


class RuleBasedSummarizer:
    def summarize(self, transcript: str, analysis: CallAnalysis, score: LeadScore) -> str:
        lines = caller_lines(transcript)
        who = analysis.caller_name or "Caller"
        topic = f" about {analysis.service.lower()}" if analysis.service else ""
        first = f' First said: "{lines[0][:140]}"' if lines else ""
        return f"{who} called{topic}. {outcome_sentence(analysis)} Lead score {score.score} ({score.grade}).{first}"


class OpenAICompatibleSummarizer:
    """Writes the summary with any OpenAI-compatible model; falls back to the rule-based one."""

    def __init__(self, base_url: str, api_key: str, model: str, client: httpx.Client | None = None):
        self._url = base_url.rstrip("/") + "/chat/completions"
        self._headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        self._model = model
        self._client = client or httpx.Client(timeout=15)
        self._fallback = RuleBasedSummarizer()

    def summarize(self, transcript: str, analysis: CallAnalysis, score: LeadScore) -> str:
        prompt = (
            "Summarise this phone call for a CRM note in 2-3 plain sentences: who called, what they "
            "needed, and what was agreed. Do not invent details.\n\n"
            f"Facts: {asdict(analysis)}\n\nTranscript:\n{transcript[:12000]}"
        )
        try:
            resp = self._client.post(
                self._url,
                headers=self._headers,
                json={"model": self._model, "temperature": 0, "messages": [{"role": "user", "content": prompt}]},
            )
            resp.raise_for_status()
            text = resp.json()["choices"][0]["message"]["content"].strip()
            if not text:
                raise ValueError("empty summary")
            return f"{text} Lead score {score.score} ({score.grade})."
        except Exception as exc:
            log.warning("summary_fallback", extra={"error": type(exc).__name__})
            return self._fallback.summarize(transcript, analysis, score)
