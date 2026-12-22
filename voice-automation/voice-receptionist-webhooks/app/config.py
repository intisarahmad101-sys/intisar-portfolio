"""Settings (environment) and business profile (JSON file)."""

from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Mapping

DEFAULT_BUSINESS = str(Path(__file__).resolve().parent.parent / "data" / "business.json")


@dataclass(frozen=True)
class Service:
    name: str
    value: float
    keywords: tuple[str, ...]


@dataclass(frozen=True)
class Department:
    name: str
    number: str
    always_available: bool = False


@dataclass(frozen=True)
class Business:
    name: str
    timezone: str
    open_hour: int
    close_hour: int
    slot_minutes: int
    open_weekdays: tuple[int, ...]
    closed_dates: tuple[date, ...]
    services: tuple[Service, ...]
    departments: dict[str, Department] = field(default_factory=dict)

    @classmethod
    def load(cls, path: str | Path) -> "Business":
        return cls.from_dict(json.loads(Path(path).read_text(encoding="utf-8")))

    @classmethod
    def from_dict(cls, d: dict) -> "Business":
        return cls(
            name=d["name"],
            timezone=d.get("timezone", "UTC"),
            open_hour=int(d.get("open_hour", 9)),
            close_hour=int(d.get("close_hour", 17)),
            slot_minutes=int(d.get("slot_minutes", 60)),
            open_weekdays=tuple(d.get("open_weekdays", [0, 1, 2, 3, 4])),
            closed_dates=tuple(date.fromisoformat(x) for x in d.get("closed_dates", [])),
            services=tuple(
                Service(s["name"], float(s.get("value", 0)), tuple(k.lower() for k in s.get("keywords", [])))
                for s in d.get("services", [])
            ),
            departments={
                k: Department(k, v["number"], bool(v.get("always_available", False)))
                for k, v in d.get("departments", {}).items()
            },
        )

    def service(self, name: str | None) -> Service | None:
        if not name:
            return None
        lowered = name.strip().lower()
        for s in self.services:
            if s.name.lower() == lowered or lowered in s.keywords:
                return s
        return None


@dataclass(frozen=True)
class Settings:
    webhook_secret: str = ""
    signature_tolerance_seconds: int = 300
    admin_token: str = ""
    database_path: str = "receptionist.db"
    business_path: str = DEFAULT_BUSINESS
    default_country_code: str = "1"

    crm_provider: str = "memory"
    ghl_token: str = ""
    ghl_location_id: str = ""
    ghl_pipeline_id: str = ""
    ghl_stage_booked_id: str = ""
    ghl_stage_hot_id: str = ""
    crm_max_attempts: int = 4
    crm_base_delay_seconds: float = 0.5

    summarizer: str = "rules"
    llm_base_url: str = "https://api.openai.com/v1"
    llm_api_key: str = ""
    llm_model: str = "gpt-4o-mini"

    log_level: str = "INFO"

    @classmethod
    def from_env(cls, env: Mapping[str, str] | None = None) -> "Settings":
        e = os.environ if env is None else env
        return cls(
            webhook_secret=e.get("WEBHOOK_SECRET", ""),
            signature_tolerance_seconds=int(e.get("SIGNATURE_TOLERANCE_SECONDS", "300")),
            admin_token=e.get("ADMIN_TOKEN", ""),
            database_path=e.get("DATABASE_PATH", "receptionist.db"),
            business_path=e.get("BUSINESS_PROFILE_PATH", DEFAULT_BUSINESS),
            default_country_code=e.get("DEFAULT_COUNTRY_CODE", "1"),
            crm_provider=e.get("CRM_PROVIDER", "memory").lower(),
            ghl_token=e.get("GHL_TOKEN", ""),
            ghl_location_id=e.get("GHL_LOCATION_ID", ""),
            ghl_pipeline_id=e.get("GHL_PIPELINE_ID", ""),
            ghl_stage_booked_id=e.get("GHL_STAGE_BOOKED_ID", ""),
            ghl_stage_hot_id=e.get("GHL_STAGE_HOT_ID", ""),
            crm_max_attempts=int(e.get("CRM_MAX_ATTEMPTS", "4")),
            crm_base_delay_seconds=float(e.get("CRM_BASE_DELAY_SECONDS", "0.5")),
            summarizer=e.get("SUMMARIZER", "rules").lower(),
            llm_base_url=e.get("LLM_BASE_URL", "https://api.openai.com/v1"),
            llm_api_key=e.get("LLM_API_KEY", ""),
            llm_model=e.get("LLM_MODEL", "gpt-4o-mini"),
            log_level=e.get("LOG_LEVEL", "INFO"),
        )

