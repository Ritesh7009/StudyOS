from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Config(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    app_env: str = "development"
    database_url: str
    jwt_secret_key: str = Field(min_length=32)
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 7
    youtube_api_key: str = ""
    cors_origins: str = "http://localhost:5173"
    frontend_url: str = "http://localhost:5173"
    log_level: str = "INFO"

    @property
    def origins(self):
        return [
            s.strip().rstrip("/")
            for s in [self.frontend_url, *self.cors_origins.split(",")]
            if s and s != "*"
        ]

    @property
    def url(self):
        return (
            self.database_url.replace("postgresql://", "postgresql+asyncpg://")
            .replace("sslmode=", "ssl=")
            .replace("&channel_binding=require", "")
        )


settings = Config()
