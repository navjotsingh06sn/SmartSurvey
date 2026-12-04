from functools import lru_cache
from typing import List
from pydantic import AliasChoices, Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url


def normalize_database_url(database_url: str) -> str:
    """Normalize hosted PostgreSQL URLs for the Psycopg 3 driver we install."""
    url = make_url(database_url.strip())
    if url.drivername in {"postgres", "postgresql"}:
        url = url.set(drivername="postgresql+psycopg")
    return url.render_as_string(hide_password=False)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "Smart Survey & Live Field Survey Management System"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    SECRET_KEY: str = "dev-secret-key-change-in-production-32-chars-min"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    DATABASE_URL: str = "postgresql+psycopg://postgres:postgres@localhost:5432/smart_survey"

    FRONTEND_URL: str = "http://localhost:5173"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = Field(
        default="",
        validation_alias=AliasChoices("SMTP_USER", "SMTP_USERNAME"),
    )
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = ""
    SMTP_USE_TLS: bool = True

    EMAIL_PROVIDER: str = "brevo"
    BREVO_API_KEY: str = ""
    BREVO_SENDER_EMAIL: str = ""
    BREVO_SENDER_NAME: str = "Smart Survey"
    RENDER: bool = False

    UPLOAD_DIR: str = "uploads"

    SEED_ADMIN_EMAIL: str = ""
    SEED_ADMIN_PASSWORD: str = ""
    SEED_ADMIN_NAME: str = "System Administrator"

    @model_validator(mode="after")
    def validate_jwt_configuration(self):
        if self.ALGORITHM != "HS256":
            raise ValueError("ALGORITHM must be HS256 when using SECRET_KEY signing")
        if self.EMAIL_PROVIDER.strip().lower() not in {"smtp", "brevo"}:
            raise ValueError("EMAIL_PROVIDER must be either 'smtp' or 'brevo'")
        if self.is_production:
            using_default_key = self.SECRET_KEY == "dev-secret-key-change-in-production-32-chars-min"
            if using_default_key or len(self.SECRET_KEY) < 32:
                raise ValueError("Production requires a unique SECRET_KEY with at least 32 characters")
            database_url = make_url(self.DATABASE_URL)
            if database_url.host in {None, "localhost", "127.0.0.1", "::1"}:
                raise ValueError(
                    "Production requires DATABASE_URL to point to a hosted PostgreSQL database; "
                    "the local development database cannot be used on Render."
                )
        return self

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def smtp_configured(self) -> bool:
        return bool(self.SMTP_HOST.strip() and self.SMTP_FROM_EMAIL.strip())

    @property
    def brevo_configured(self) -> bool:
        return bool(self.BREVO_API_KEY.strip() and self.brevo_sender_email)

    @property
    def brevo_sender_email(self) -> str:
        return self.BREVO_SENDER_EMAIL.strip() or self.SMTP_FROM_EMAIL.strip()

    @property
    def email_configured(self) -> bool:
        if self.EMAIL_PROVIDER.strip().lower() == "brevo":
            return self.brevo_configured
        return self.smtp_configured

    @property
    def is_production(self) -> bool:
        return self.RENDER or self.ENVIRONMENT.strip().lower() in {"production", "prod"}

    @property
    def is_development(self) -> bool:
        return not self.is_production and self.ENVIRONMENT.strip().lower() in {"development", "dev", "local"}


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
