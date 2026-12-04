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


def test_brevo_api_key_is_trimmed_before_request(monkeypatch):
    configured = Settings(
        _env_file=None,
        ENVIRONMENT="production",
        SECRET_KEY="s" * 48,
        DATABASE_URL="postgresql+psycopg://user:pass@db.example.com/survey",
        EMAIL_PROVIDER="brevo",
        BREVO_API_KEY="  test-api-key\r\n",
        BREVO_SENDER_EMAIL="verified@example.com",
    )
    calls = {}

    def fake_post(url, *, headers, json, timeout):
        calls.update(headers=headers)
        return SimpleNamespace(status_code=201)

    monkeypatch.setattr(email_service, "settings", configured)
    monkeypatch.setattr(email_service.httpx, "post", fake_post)

    assert email_service.send_email("surveyor@example.com", "Verify", "Your code")
    assert calls["headers"]["api-key"] == "test-api-key"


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



def test_render_marker_forces_production_mode_even_if_environment_says_development():
    configured = Settings(
        _env_file=None,
        ENVIRONMENT="development",
        RENDER=True,
        SECRET_KEY="s" * 48,
        DATABASE_URL="postgresql+psycopg://user:pass@db.example.com/survey",
    )
    assert configured.is_production is True
    assert configured.is_development is False


def test_verification_email_contains_html_and_plain_text_with_expiry(monkeypatch):
    calls = {}
    monkeypatch.setattr(email_service, "settings", SimpleNamespace(BREVO_SENDER_NAME="Smart Survey"))
    def capture(*args):
        calls["args"] = args
        return True
    monkeypatch.setattr(email_service, "send_email", capture)

    assert email_service.send_verification_email("person@example.com", "048219") is True
    recipient, subject, plain_text, html_body = calls["args"]
    assert recipient == "person@example.com"
    assert subject == "Verify your Smart Survey email address"
    assert "048219" in plain_text and "expires in 10 minutes" in plain_text
    assert "048219" in html_body and "expires in 10 minutes" in html_body
    assert "<table" in html_body


def test_brevo_rejected_statuses_return_failure_without_logging_secrets(monkeypatch, caplog):
    configured = Settings(
        _env_file=None,
        ENVIRONMENT="production",
        SECRET_KEY="s" * 48,
        DATABASE_URL="postgresql+psycopg://user:pass@db.example.com/survey",
        EMAIL_PROVIDER="brevo",
        BREVO_API_KEY="private-test-key",
        BREVO_SENDER_EMAIL="verified@example.com",
    )
    monkeypatch.setattr(email_service, "settings", configured)
    for response_code in (401, 403, 429):
        monkeypatch.setattr(email_service.httpx, "post", lambda *args, _code=response_code, **kwargs: SimpleNamespace(status_code=_code))
        assert not email_service.send_email("recipient@example.com", "Test", "OTP 884201")
    output = caplog.text
    assert "private-test-key" not in output
    assert "884201" not in output
    assert "recipient@example.com" not in output
    assert "r***@example.com" in output
    assert "reason=invalid_or_missing_api_key" in output
    assert "reason=forbidden_or_sender_rejected" in output


def test_brevo_timeout_returns_failure(monkeypatch):
    configured = Settings(
        _env_file=None,
        ENVIRONMENT="production",
        SECRET_KEY="s" * 48,
        DATABASE_URL="postgresql+psycopg://user:pass@db.example.com/survey",
        EMAIL_PROVIDER="brevo",
        BREVO_API_KEY="test-api-key",
        BREVO_SENDER_EMAIL="verified@example.com",
    )
    monkeypatch.setattr(email_service, "settings", configured)
    monkeypatch.setattr(email_service.httpx, "post", lambda *args, **kwargs: (_ for _ in ()).throw(httpx.TimeoutException("timeout")))
    assert not email_service.send_email("recipient@example.com", "Test", "body")



def test_email_provider_defaults_to_brevo():
    assert Settings(_env_file=None).EMAIL_PROVIDER == "brevo"


def test_email_otp_is_six_digits():
    from app.core.security import generate_email_otp

    for _ in range(20):
        otp = generate_email_otp()
        assert len(otp) == 6
        assert otp.isdigit()
