from datetime import datetime, timedelta, timezone
import asyncio
from types import SimpleNamespace
import uuid

import pytest
from fastapi import HTTPException

from app.core.security import hash_token
from app.models.user import AuthToken, User
from app.routers.auth import verify_email
from app.schemas.auth import ResendVerificationRequest, VerifyEmailRequest
from app.core.config import Settings
from app.routers import auth as auth_router


class QueryStub:
    def __init__(self, model, user, token, db):
        self.model = model
        self.user = user
        self.token = token
        self.db = db

    def filter(self, *_conditions):
        return self

    def order_by(self, *_columns):
        return self

    def with_for_update(self):
        return self

    def first(self):
        if self.model is User:
            return self.user
        if self.model is AuthToken and self.token.used_at is None and self.token.revoked_at is None:
            return self.token
        return None

    def scalar(self):
        return self.db.recent_count

    def update(self, values, **_kwargs):
        if self.model is AuthToken and self.token.used_at is None and self.token.revoked_at is None:
            self.token.revoked_at = values["revoked_at"]
            return 1
        return 0


class DbStub:
    def __init__(self, user, token):
        self.user = user
        self.token = token
        self.commits = 0
        self.added = []
        self.recent_count = 1
        self.rollbacks = 0

    def query(self, model):
        return QueryStub(model, self.user, self.token, self)

    def commit(self):
        self.commits += 1

    def add(self, item):
        self.added.append(item)

    def rollback(self):
        self.rollbacks += 1


def make_verification_db(otp="048219", expires_at=None):
    email = "surveyor@example.com"
    user = SimpleNamespace(id=uuid.uuid4(), email=email, is_email_verified=False)
    token = SimpleNamespace(
        id=uuid.uuid4(),
        user_id=user.id,
        token_hash=hash_token(f"{email}:{otp}"),
        token_type="email_verification",
        expires_at=expires_at or datetime.now(timezone.utc) + timedelta(minutes=10),
        created_at=datetime.now(timezone.utc),
        used_at=None,
        revoked_at=None,
        verification_attempts=0,
    )
    return email, user, token, DbStub(user, token)


def test_correct_otp_verifies_account_and_consumes_token():
    email, user, token, db = make_verification_db()
    result = verify_email(VerifyEmailRequest(email=email, otp="048219"), db)
    assert result.message == "Email verified successfully."
    assert user.is_email_verified is True
    assert token.used_at is not None
    assert db.commits == 1


def test_incorrect_otp_is_counted_and_locked_after_five_attempts():
    email, user, token, db = make_verification_db()
    for _ in range(5):
        with pytest.raises(HTTPException) as error:
            verify_email(VerifyEmailRequest(email=email, otp="999999"), db)
        assert error.value.status_code == 400
    assert token.verification_attempts == 5
    assert token.revoked_at is not None
    assert user.is_email_verified is False


def test_expired_otp_is_rejected_without_verifying_account():
    email, user, token, db = make_verification_db(expires_at=datetime.now(timezone.utc) - timedelta(seconds=1))
    with pytest.raises(HTTPException) as error:
        verify_email(VerifyEmailRequest(email=email, otp="048219"), db)
    assert error.value.status_code == 400
    assert token.used_at is None
    assert user.is_email_verified is False


def test_used_otp_cannot_be_replayed():
    email, user, token, db = make_verification_db()
    token.used_at = datetime.now(timezone.utc)
    user.is_email_verified = True
    with pytest.raises(HTTPException) as error:
        verify_email(VerifyEmailRequest(email=email, otp="048219"), db)
    assert error.value.status_code == 400
    assert db.commits == 0



def production_email_settings():
    return Settings(
        _env_file=None,
        ENVIRONMENT="production",
        SECRET_KEY="s" * 48,
        DATABASE_URL="postgresql+psycopg://user:pass@db.example.com/survey",
        BREVO_API_KEY="test-api-key",
        BREVO_SENDER_EMAIL="verified@example.com",
    )


def test_resend_sends_new_otp_then_invalidates_previous(monkeypatch):
    email, user, previous, db = make_verification_db()
    previous.created_at = datetime.now(timezone.utc) - timedelta(minutes=2)
    sent = {}
    monkeypatch.setattr(auth_router, "settings", production_email_settings())
    async def capture_delivery(_email, otp):
        sent["otp"] = otp
        return True
    monkeypatch.setattr(auth_router, "send_verification_email", capture_delivery)

    result = asyncio.run(auth_router.resend_verification(ResendVerificationRequest(email=email), db))

    assert previous.revoked_at is not None
    assert db.commits == 1
    new_token = next(item for item in db.added if isinstance(item, AuthToken))
    assert new_token.token_hash == hash_token(f"{email}:{sent['otp']}")
    now = datetime.now(timezone.utc)
    assert now < new_token.expires_at <= now + timedelta(minutes=11)


def test_failed_resend_preserves_previous_code_and_records_rate_attempt(monkeypatch):
    email, _user, previous, db = make_verification_db()
    previous.created_at = datetime.now(timezone.utc) - timedelta(minutes=2)
    monkeypatch.setattr(auth_router, "settings", production_email_settings())
    async def fail_delivery(*_args):
        return False
    monkeypatch.setattr(auth_router, "send_verification_email", fail_delivery)

    with pytest.raises(HTTPException) as error:
        asyncio.run(auth_router.resend_verification(ResendVerificationRequest(email=email), db))

    assert error.value.status_code == 502
    assert previous.revoked_at is None
    failed_attempt = next(item for item in db.added if isinstance(item, AuthToken))
    assert failed_attempt.revoked_at is not None


def test_resend_enforces_one_minute_cooldown(monkeypatch):
    email, _user, previous, db = make_verification_db()
    previous.created_at = datetime.now(timezone.utc) - timedelta(seconds=20)
    monkeypatch.setattr(auth_router, "settings", production_email_settings())
    monkeypatch.setattr(auth_router, "send_verification_email", lambda *_args: pytest.fail("must not send during cooldown"))

    with pytest.raises(HTTPException) as error:
        asyncio.run(auth_router.resend_verification(ResendVerificationRequest(email=email), db))

    assert error.value.status_code == 429
    assert error.value.headers["Retry-After"]


def test_resend_enforces_hourly_limit(monkeypatch):
    email, _user, _previous, db = make_verification_db()
    db.recent_count = 5
    monkeypatch.setattr(auth_router, "settings", production_email_settings())
    monkeypatch.setattr(auth_router, "send_verification_email", lambda *_args: pytest.fail("must not send after hourly limit"))

    with pytest.raises(HTTPException) as error:
        asyncio.run(auth_router.resend_verification(ResendVerificationRequest(email=email), db))

    assert error.value.status_code == 429
    assert error.value.headers["Retry-After"] == "3600"
