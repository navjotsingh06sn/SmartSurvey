import pytest
from pydantic import ValidationError

from app.core.config import Settings, normalize_database_url


@pytest.mark.parametrize(
    ("database_url", "expected_driver"),
    [
        ("postgres://user:pass@db.example.com/survey?sslmode=require", "postgresql+psycopg"),
        ("postgresql://user:pass@db.example.com/survey?sslmode=require", "postgresql+psycopg"),
        ("postgresql+psycopg://user:pass@db.example.com/survey?sslmode=require", "postgresql+psycopg"),
    ],
)
def test_hosted_postgres_urls_use_psycopg(database_url, expected_driver):
    assert normalize_database_url(database_url).startswith(expected_driver + "://")
    assert "sslmode=require" in normalize_database_url(database_url)


def test_production_rejects_localhost_database_url():
    with pytest.raises(ValidationError, match="hosted PostgreSQL database"):
        Settings(
            _env_file=None,
            ENVIRONMENT="production",
            SECRET_KEY="s" * 48,
            DATABASE_URL="postgresql+psycopg://user:pass@localhost:5432/survey",
        )


def test_production_accepts_hosted_database_url():
    settings = Settings(
        _env_file=None,
        ENVIRONMENT="production",
        SECRET_KEY="s" * 48,
        DATABASE_URL="postgresql://user:pass@db.example.com/survey?sslmode=require",
        BREVO_API_KEY="test-api-key",
        BREVO_SENDER_EMAIL="verified@example.com",
    )
    assert settings.DATABASE_URL.startswith("postgresql://")
