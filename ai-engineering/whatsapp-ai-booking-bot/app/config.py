"""Runtime configuration, read once from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Mapping

DEFAULT_KB = str(Path(__file__).resolve().parent.parent / "data" / "knowledge_base.json")


def _bool(value: str | None, default: bool) -> bool:
    if value is None or value.strip() == "":
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _weekdays(value: str | None) -> tuple[int, ...]:
    """Parse "0-5" or "0,1,2,3,4" (Monday = 0) into a tuple of weekday numbers."""
    if not value:
        return (0, 1, 2, 3, 4, 5)
    days: set[int] = set()
    for part in value.split(","):
        part = part.strip()
        if "-" in part:
            lo, hi = part.split("-", 1)
            days.update(range(int(lo), int(hi) + 1))
        elif part:
            days.add(int(part))
    return tuple(sorted(d for d in days if 0 <= d <= 6))


@dataclass(frozen=True)
class Settings:
    # WhatsApp Cloud API
    verify_token: str = ""
    app_secret: str = ""
    access_token: str = ""
    phone_number_id: str = ""
    graph_api_version: str = "v21.0"
    dry_run: bool = True

    # Business and calendar
    business_name: str = "Bright Smile Dental"
    timezone: str = "America/Chicago"
    open_hour: int = 9
    close_hour: int = 17
    slot_minutes: int = 30
    open_weekdays: tuple[int, ...] = (0, 1, 2, 3, 4, 5)
    booking_horizon_days: int = 21

    # Storage and content
    database_path: str = "whatsapp_bot.db"
    knowledge_base_path: str = DEFAULT_KB

    # Language model (optional)
    llm_provider: str = "rules"
    llm_base_url: str = "https://api.openai.com/v1"
    llm_api_key: str = ""
    llm_model: str = "gpt-4o-mini"
    llm_timeout_seconds: float = 12.0

    # Operations
    admin_token: str = ""
    rate_limit_capacity: int = 8
    rate_limit_refill_seconds: float = 4.0
    log_level: str = "INFO"

    @classmethod
    def from_env(cls, env: Mapping[str, str] | None = None) -> "Settings":
        e = os.environ if env is None else env
        return cls(
            verify_token=e.get("WHATSAPP_VERIFY_TOKEN", ""),
            app_secret=e.get("WHATSAPP_APP_SECRET", ""),
            access_token=e.get("WHATSAPP_ACCESS_TOKEN", ""),
            phone_number_id=e.get("WHATSAPP_PHONE_NUMBER_ID", ""),
            graph_api_version=e.get("GRAPH_API_VERSION", "v21.0"),
            dry_run=_bool(e.get("DRY_RUN"), True),
            business_name=e.get("BUSINESS_NAME", "Bright Smile Dental"),
            timezone=e.get("BUSINESS_TZ", "America/Chicago"),
            open_hour=int(e.get("OPEN_HOUR", "9")),
            close_hour=int(e.get("CLOSE_HOUR", "17")),
            slot_minutes=int(e.get("SLOT_MINUTES", "30")),
            open_weekdays=_weekdays(e.get("OPEN_WEEKDAYS")),
            booking_horizon_days=int(e.get("BOOKING_HORIZON_DAYS", "21")),
            database_path=e.get("DATABASE_PATH", "whatsapp_bot.db"),
            knowledge_base_path=e.get("KNOWLEDGE_BASE_PATH", DEFAULT_KB),
            llm_provider=e.get("LLM_PROVIDER", "rules").lower(),
            llm_base_url=e.get("LLM_BASE_URL", "https://api.openai.com/v1"),
            llm_api_key=e.get("LLM_API_KEY", ""),
            llm_model=e.get("LLM_MODEL", "gpt-4o-mini"),
            llm_timeout_seconds=float(e.get("LLM_TIMEOUT_SECONDS", "12")),
            admin_token=e.get("ADMIN_TOKEN", ""),
            rate_limit_capacity=int(e.get("RATE_LIMIT_CAPACITY", "8")),
            rate_limit_refill_seconds=float(e.get("RATE_LIMIT_REFILL_SECONDS", "4")),
            log_level=e.get("LOG_LEVEL", "INFO"),
        )
