import asyncio
from types import SimpleNamespace

import httpx
import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.services import email_service


class FakeAsyncClient:
    def __init__(self, *, response=None, error=None, **kwargs):
        self.response = response
        self.error = error
        self.timeout = kwargs.get("timeout")

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return None

    async def post(self, url, *, headers, json):
        self.url = url
        self.headers = headers
        self.payload = json
        if self.error:
            raise self.error
        return self.response


def production_settings(**overrides):
    values = {
        "_env_file": None,
        "ENVIRONMENT": "production",
        "SECRET_KEY": "s" * 48,
        "DATABASE_URL": "postgresql+psycopg://user:pass@db.example.com/survey",
        "BREVO_API_KEY": "test-api-key",
        "BREVO_SENDER_EMAIL": "verified@example.com",
        "BREVO_SENDER_NAME": "Verified Sender",
    }
    values.update(overrides)
    return Settings(**values)


def test_brevo_email_uses_https_api_and_configured_sender(monkeypatch):
    configured = production_settings()
    calls = {}
    client = FakeAsyncClient(response=httpx.Response(201, json={"messageId": "msg-123"}))

    class FakeClient(FakeAsyncClient):
        async def post(self, url, *, headers, json):
            calls.update(url=url, headers=headers, json=json, timeout=self.timeout)
            return client.response

    monkeypatch.setattr(email_service, "settings", configured)
    monkeypatch.setattr(email_service.httpx, "AsyncClient", FakeClient)

    assert asyncio.run(email_service.send_email("surveyor@example.com", "Verify", "Your code is 123456"))
    assert calls["url"] == "https://api.brevo.com/v3/smtp/email"
    assert calls["headers"] == {
        "accept": "application/json",
        "api-key": "test-api-key",
        "content-type": "application/json",
    }
    assert calls["json"] == {
        "sender": {"email": "verified@example.com", "name": "Verified Sender"},
        "to": [{"email": "surveyor@example.com"}],
        "subject": "Verify",
        "textContent": "Your code is 123456",
    }
    assert calls["timeout"] == 15


def test_brevo_api_key_is_trimmed_before_request(monkeypatch):
    configured = production_settings(BREVO_API_KEY="  test-api-key\r\n")
    calls = {}

    class FakeClient(FakeAsyncClient):
        async def post(self, url, *, headers, json):
            calls.update(headers=headers)
            return httpx.Response(201)

    monkeypatch.setattr(email_service, "settings", configured)
    monkeypatch.setattr(email_service.httpx, "AsyncClient", FakeClient)

    assert asyncio.run(email_service.send_email("surveyor@example.com", "Verify", "Your code"))
    assert calls["headers"]["api-key"] == "test-api-key"


def test_brevo_network_failure_returns_false(monkeypatch):
    configured = production_settings()
    client = FakeAsyncClient(error=httpx.ConnectError("network unavailable"))
    monkeypatch.setattr(email_service, "settings", configured)
    monkeypatch.setattr(email_service.httpx, "AsyncClient", lambda **_kwargs: client)

    assert not asyncio.run(email_service.send_email("surveyor@example.com", "Verify", "Your code"))


def test_brevo_provider_requires_api_key_and_sender():
    no_key = Settings(_env_file=None, BREVO_SENDER_EMAIL="verified@example.com")
    no_sender = Settings(_env_file=None, BREVO_API_KEY="test-api-key")

    assert not no_key.brevo_configured
    assert not no_sender.brevo_configured


def test_production_requires_brevo_configuration():
    with pytest.raises(ValidationError, match="BREVO_API_KEY and BREVO_SENDER_EMAIL"):
        Settings(
            _env_file=None,
            ENVIRONMENT="production",
            SECRET_KEY="s" * 48,
            DATABASE_URL="postgresql+psycopg://user:pass@db.example.com/survey",
        )


def test_render_marker_forces_production_mode_even_if_environment_says_development():
    configured = production_settings(ENVIRONMENT="development", RENDER=True)
    assert configured.is_production is True
    assert configured.is_development is False


def test_verification_email_contains_html_and_plain_text_with_expiry(monkeypatch):
    calls = {}
    monkeypatch.setattr(email_service, "settings", SimpleNamespace(BREVO_SENDER_NAME="Smart Survey"))

    async def capture(*args):
        calls["args"] = args
        return True

    monkeypatch.setattr(email_service, "send_email", capture)

    assert asyncio.run(email_service.send_verification_email("person@example.com", "048219")) is True
    recipient, subject, plain_text, html_body = calls["args"]
    assert recipient == "person@example.com"
    assert subject == "Verify your Smart Survey email address"
    assert "048219" in plain_text and "expires in 10 minutes" in plain_text
    assert "048219" in html_body and "expires in 10 minutes" in html_body
    assert "<table" in html_body


def test_password_reset_email_sends_a_ten_minute_code(monkeypatch):
    calls = {}

    async def capture(*args):
        calls["args"] = args
        return True

    monkeypatch.setattr(email_service, "send_email", capture)

    assert asyncio.run(email_service.send_password_reset_email("person@example.com", "624180"))
    recipient, subject, body = calls["args"]
    assert recipient == "person@example.com"
    assert subject == "Reset your Smart Survey password"
    assert "624180" in body
    assert "expires in 10 minutes" in body


def test_brevo_rejections_return_failure_without_logging_secrets(monkeypatch, caplog):
    configured = production_settings(BREVO_API_KEY="private-test-key")
    monkeypatch.setattr(email_service, "settings", configured)

    class FakeClient(FakeAsyncClient):
        async def post(self, url, *, headers, json):
            response_code = int(json["subject"])
            error_body = {"code": "unauthorized"} if response_code == 401 else {"code": "sender_rejected"}
            return httpx.Response(response_code, json=error_body)

    monkeypatch.setattr(email_service.httpx, "AsyncClient", FakeClient)
    for response_code in (400, 401, 403, 429, 500):
        assert not asyncio.run(email_service.send_email("recipient@example.com", str(response_code), "OTP 884201"))

    output = caplog.text
    assert "private-test-key" not in output
    assert "884201" not in output
    assert "recipient@example.com" not in output
    assert "r***@example.com" in output
    assert "reason=invalid_or_missing_api_key" in output
    assert "reason=forbidden_or_sender_rejected" in output
    assert "reason=provider_rejected_request" in output
    assert "reason=provider_temporarily_unavailable" in output
    assert "provider_error_code=unauthorized" in output


def test_brevo_timeout_returns_failure(monkeypatch):
    configured = production_settings()
    client = FakeAsyncClient(error=httpx.TimeoutException("timeout"))
    monkeypatch.setattr(email_service, "settings", configured)
    monkeypatch.setattr(email_service.httpx, "AsyncClient", lambda **_kwargs: client)
    assert not asyncio.run(email_service.send_email("recipient@example.com", "Test", "body"))


def test_email_otp_is_six_digits():
    from app.core.security import generate_email_otp

    for _ in range(20):
        otp = generate_email_otp()
        assert len(otp) == 6
        assert otp.isdigit()
