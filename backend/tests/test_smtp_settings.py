from app.core.config import Settings


def test_smtp_user_accepts_legacy_smtp_username_setting():
    settings = Settings(
        _env_file=None,
        SMTP_USERNAME="mailer@example.com",
    )

    assert settings.SMTP_USER == "mailer@example.com"
