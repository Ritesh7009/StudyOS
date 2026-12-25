from __future__ import annotations

import logging
import os
import ssl
from functools import lru_cache
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger("studyos.config")

_FORBIDDEN_WEAK_SECRETS = {
    "",
    "secret",
    "changeme",
    "change-me",
    "dev",
    "development",
    "replace-with-strong-random-secret",
}


def normalize_database_url(raw: str) -> tuple[str, dict[str, object]]:
    """Normalize local or Neon PostgreSQL URLs to SQLAlchemy asyncpg format.

    Strips libpq-specific sslmode/channel_binding query parameters and translates
    SSL settings into asyncpg connect_args without ever logging credentials.
    """
    value = (raw or "").strip()
    if not value:
        raise ValueError("DATABASE_URL is required.")

    parts = urlsplit(value)
    scheme = parts.scheme.lower()
    if scheme in {"postgres", "postgresql", "postgresql+psycopg", "postgresql+psycopg2"}:
        scheme = "postgresql+asyncpg"
    elif scheme != "postgresql+asyncpg":
        raise ValueError(f"Unsupported DATABASE_URL scheme: {parts.scheme}")

    query = dict(parse_qsl(parts.query, keep_blank_values=True))
    sslmode = query.pop("sslmode", "").lower()
    query.pop("channel_binding", None)

    connect_args: dict[str, object] = {}
    hostname = (parts.hostname or "").lower()
    is_neon = hostname.endswith(".neon.tech") or "neon.tech" in hostname
    if sslmode in {"require", "verify-ca", "verify-full"} or (is_neon and sslmode != "disable"):
        ctx = ssl.create_default_context()
        connect_args["ssl"] = ctx

    normalized = urlunsplit((scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))
    return normalized, connect_args


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: str = Field(default="development", alias="APP_ENV")
    database_url: str = Field(default="", alias="DATABASE_URL")
    jwt_secret_key: str = Field(default="", alias="JWT_SECRET_KEY")
    youtube_api_key: str = Field(default="", alias="YOUTUBE_API_KEY")
    access_token_expire_minutes: int = Field(default=15, ge=5, le=120, alias="ACCESS_TOKEN_EXPIRE_MINUTES")
    refresh_token_expire_days: int = Field(default=14, ge=1, le=90, alias="REFRESH_TOKEN_EXPIRE_DAYS")
    frontend_url: str = Field(default="http://localhost:5173", alias="FRONTEND_URL")
    cors_origins: str = Field(default="http://localhost:5173,http://localhost:3000", alias="CORS_ORIGINS")
    log_level: str = Field(default="INFO", alias="LOG_LEVEL")

    @field_validator("jwt_secret_key")
    @classmethod
    def validate_jwt_secret(cls, value: str) -> str:
        env = os.getenv("APP_ENV", "development").lower()
        cleaned = value.strip()
        if cleaned.lower() in _FORBIDDEN_WEAK_SECRETS or len(cleaned) < 32:
            if env in {"production", "staging"}:
                raise ValueError("JWT_SECRET_KEY must be at least 32 characters and cryptographically random.")
        return cleaned

    @property
    def cors_origin_list(self) -> list[str]:
        origins = [o.strip() for o in self.cors_origins.split(",") if o.strip()]
        if self.frontend_url and self.frontend_url not in origins:
            origins.append(self.frontend_url)
        return origins

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() in {"production", "staging"}

    @property
    def youtube_configured(self) -> bool:
        return bool(self.youtube_api_key.strip())


@lru_cache
def get_settings() -> Settings:
    return Settings()
