from types import SimpleNamespace

import httpx

from app.core.config import Settings
from app.services import email_service


def test_brevo_email_uses_https_api_and_configured_sender(monkeypatch):
    configured = Settings(
        _env_file=None,
        ENVIRONMENT="production",
        SECRET_KEY="s" * 48,
        DATABASE_URL="postgresql+psycopg://user:pass@db.example.com/survey",
        EMAIL_PROVIDER="brevo",
        BREVO_API_KEY="test-api-key",
        BREVO_SENDER_EMAIL="verified@example.com",
        BREVO_SENDER_NAME="Verified Sender",
    )
    calls = {}

    def fake_post(url, *, headers, json, timeout):
        calls.update(url=url, headers=headers, json=json, timeout=timeout)
        return SimpleNamespace(raise_for_status=lambda: None)

    monkeypatch.setattr(email_service, "settings", configured)
    monkeypatch.setattr(email_service.httpx, "post", fake_post)

    assert email_service.send_email("surveyor@example.com", "Verify", "Your code is 123456")
    assert calls["url"] == "https://api.brevo.com/v3/smtp/email"
    assert calls["headers"]["api-key"] == "test-api-key"
    assert calls["json"] == {
        "sender": {"email": "verified@example.com", "name": "Verified Sender"},
        "to": [{"email": "surveyor@example.com"}],
        "subject": "Verify",
        "textContent": "Your code is 123456",
    }
    assert calls["timeout"] == 15


def test_brevo_email_api_failure_returns_false(monkeypatch):
    configured = Settings(
        _env_file=None,
        EMAIL_PROVIDER="brevo",
        BREVO_API_KEY="test-api-key",
        SMTP_FROM_EMAIL="verified@example.com",
    )

    def failed_post(*args, **kwargs):
        request = httpx.Request("POST", "https://api.brevo.com/v3/smtp/email")
        raise httpx.ConnectError("network unavailable", request=request)

    monkeypatch.setattr(email_service, "settings", configured)
    monkeypatch.setattr(email_service.httpx, "post", failed_post)

    assert not email_service.send_email("surveyor@example.com", "Verify", "Your code")


def test_brevo_provider_requires_api_key_and_sender():
    no_key = Settings(_env_file=None, EMAIL_PROVIDER="brevo", BREVO_SENDER_EMAIL="verified@example.com")
    no_sender = Settings(_env_file=None, EMAIL_PROVIDER="brevo", BREVO_API_KEY="test-api-key")

    assert not no_key.email_configured
    assert not no_sender.email_configured


def test_brevo_sender_falls_back_to_existing_smtp_from_address():
    configured = Settings(
        _env_file=None,
        EMAIL_PROVIDER="brevo",
        BREVO_API_KEY="test-api-key",
        SMTP_FROM_EMAIL="legacy-verified@example.com",
    )
    assert configured.email_configured
    assert configured.brevo_sender_email == "legacy-verified@example.com"
