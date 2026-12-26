from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_ENV: str = "development"
    APP_NAME: str = "MedSync by GARUD API"
    HOSPITAL_NAME: str = "Blount Memorial Foundation Hospital"
    API_PREFIX: str = "/api"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"
    CORS_ORIGIN_REGEX: str = ""

    # Firebase
    FIREBASE_PROJECT_ID: str = "medsync-12a3e"
    FIREBASE_SERVICE_ACCOUNT_PATH: str = ""
    FIREBASE_SERVICE_ACCOUNT_JSON: str = ""

    # Opt-in local demo sandbox (never enabled in production)
    ENABLE_LOCAL_DEMO_MODE: bool = False

    # Bootstrap key for initial Main Admin script
    BOOTSTRAP_SECRET: str = ""

    # Gemini AI (backend only)
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"

    LOG_LEVEL: str = "INFO"

    @property
    def cors_origin_list(self) -> list[str]:
        origins: list[str] = []
        for raw in self.CORS_ORIGINS.split(","):
            cleaned = raw.strip().strip('"').strip("'").rstrip("/")
            if cleaned and cleaned not in origins:
                origins.append(cleaned)
        return origins

    @property
    def cors_origin_regex(self) -> str | None:
        raw = self.CORS_ORIGIN_REGEX.strip()
        return raw or None

    @property
    def resolved_service_account_path(self) -> Path | None:
        raw = self.FIREBASE_SERVICE_ACCOUNT_PATH.strip()
        if not raw:
            return None
        p = Path(raw)
        if not p.is_absolute():
            p = (BACKEND_DIR / p).resolve()
        return p if p.exists() else None


@lru_cache
def get_settings() -> Settings:
    return Settings()
