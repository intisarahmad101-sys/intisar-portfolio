import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    database_url: str = os.getenv("DATABASE_URL", "sqlite:///./clinic.db")
    jwt_secret: str = os.getenv("JWT_SECRET", "dev-only-change-me-0123456789abcdef")
    jwt_minutes: int = int(os.getenv("JWT_MINUTES", "120"))
    clinic_tz: str = os.getenv("CLINIC_TZ", "Asia/Dubai")
    open_hour: int = 9
    close_hour: int = 17
    cors_origins: tuple[str, ...] = tuple(os.getenv("CORS_ORIGINS", "http://localhost:3000").split(","))


settings = Settings()
