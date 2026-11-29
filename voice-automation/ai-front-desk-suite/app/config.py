import os
from dataclasses import dataclass, field


def _env(name: str, default: str = "") -> str:
    return os.getenv(name, default)


@dataclass
class Settings:
    business_name: str = _env("BUSINESS_NAME", "Cool Breeze HVAC")
    business_phone: str = _env("BUSINESS_FORWARD_TO", "+15125550100")   # the owner's real phone
    timezone: str = _env("BUSINESS_TZ", "America/Chicago")
    quiet_start: int = int(_env("QUIET_START_HOUR", "21"))   # no texts or calls 9pm-8am local time
    quiet_end: int = int(_env("QUIET_END_HOUR", "8"))
    dedupe_hours: int = int(_env("TEXTBACK_DEDUPE_HOURS", "12"))
    avg_job_value: int = int(_env("AVG_JOB_VALUE", "350"))  # used for the revenue estimate on the ops dashboard
    booking_link: str = _env("BOOKING_LINK", "https://example.com/book")
    public_base_url: str = _env("PUBLIC_BASE_URL", "https://voice.example.com")
    database_url: str = _env("DATABASE_URL", "sqlite:///./frontdesk.db")

    twilio_sid: str = _env("TWILIO_ACCOUNT_SID")
    twilio_token: str = _env("TWILIO_AUTH_TOKEN", "test-twilio-token")
    twilio_number: str = _env("TWILIO_NUMBER", "+15125550199")
    validate_twilio: bool = _env("VALIDATE_TWILIO_SIGNATURE", "1") == "1"

    retell_api_key: str = _env("RETELL_API_KEY", "test-retell-key")
    retell_agent_id: str = _env("RETELL_OUTBOUND_AGENT_ID")
    retell_from_number: str = _env("RETELL_FROM_NUMBER", "+15125550199")

    lead_webhook_secret: str = _env("LEAD_WEBHOOK_SECRET", "test-lead-secret")
    dry_run: bool = _env("DRY_RUN", "1") == "1"   # log messages/calls instead of sending them
    extra: dict = field(default_factory=dict)


settings = Settings()
