from datetime import datetime, timezone
from email.message import EmailMessage
from html import escape
import logging
import smtplib
import ssl
from typing import Optional

import httpx

from app.core.config import settings

logger = logging.getLogger("smart_survey.email")
BREVO_EMAIL_URL = "https://api.brevo.com/v3/smtp/email"


def _mask_email(email: str) -> str:
    local, separator, domain = email.partition("@")
    if not separator:
        return "***"
    visible = local[:1] if local else ""
    return f"{visible}***@{domain}"


def _provider_error_category(status_code: int) -> str:
    if status_code == 401:
        return "invalid_or_missing_api_key"
    if status_code == 403:
        return "forbidden_or_sender_rejected"
    if status_code == 429:
        return "rate_limited"
    if status_code >= 500 or status_code in (408, 425):
        return "provider_temporarily_unavailable"
    return "provider_rejected_request"


def send_email(to_email: str, subject: str, body_text: str, body_html: Optional[str] = None) -> bool:
    """Send a transactional message using only the explicitly selected provider."""
    provider = settings.EMAIL_PROVIDER.strip().lower()
    recipient = _mask_email(to_email)
    attempted_at = datetime.now(timezone.utc).isoformat()
    logger.info("email_delivery_attempt provider=%s recipient=%s at=%s", provider, recipient, attempted_at)

    if provider == "brevo":
        if not settings.brevo_configured:
            if settings.is_development:
                logger.info("email_delivery_simulated provider=brevo recipient=%s", recipient)
                return True
            logger.error("email_delivery_failed provider=brevo recipient=%s reason=configuration_missing", recipient)
            return False
        try:
            email_payload = {
                "sender": {
                    "email": settings.brevo_sender_email,
                    "name": settings.BREVO_SENDER_NAME.strip() or "Smart Survey",
                },
                "to": [{"email": to_email}],
                "subject": subject,
                "textContent": body_text,
            }
            if body_html:
                email_payload["htmlContent"] = body_html
            response = httpx.post(
                BREVO_EMAIL_URL,
                headers={
                    "accept": "application/json",
                    # Render secrets can accidentally include surrounding whitespace
                    # when copied. Brevo treats that as a different (invalid) key.
                    "api-key": settings.BREVO_API_KEY.strip(),
                    "content-type": "application/json",
                },
                json=email_payload,
                timeout=15,
            )
        except httpx.TimeoutException:
            logger.error("email_delivery_failed provider=brevo recipient=%s reason=timeout", recipient)
            return False
        except httpx.RequestError as exc:
            logger.error("email_delivery_failed provider=brevo recipient=%s reason=connection_error error_type=%s", recipient, type(exc).__name__)
            return False
        except Exception as exc:
            logger.error("email_delivery_failed provider=brevo recipient=%s reason=request_error error_type=%s", recipient, type(exc).__name__)
            return False

        status_code = getattr(response, "status_code", 201)
        if 200 <= status_code < 300:
            message_id = None
            try:
                message_id = response.json().get("messageId")
            except (AttributeError, TypeError, ValueError):
                pass
            logger.info(
                "email_delivery_succeeded provider=brevo recipient=%s http_status=%s message_id=%s",
                recipient,
                status_code,
                message_id or "unavailable",
            )
            return True

        logger.error(
            "email_delivery_failed provider=brevo recipient=%s http_status=%s reason=%s",
            recipient,
            status_code,
            _provider_error_category(status_code),
        )
        return False

    if provider != "smtp":
        logger.error("email_delivery_failed provider=%s recipient=%s reason=unsupported_provider", provider, recipient)
        return False
    if not settings.smtp_configured:
        if settings.is_development:
            logger.info("email_delivery_simulated provider=smtp recipient=%s", recipient)
            return True
        logger.error("email_delivery_failed provider=smtp recipient=%s reason=configuration_missing", recipient)
        return False

    try:
        message = EmailMessage()
        message["Subject"] = subject
        message["From"] = settings.SMTP_FROM_EMAIL
        message["To"] = to_email
        message.set_content(body_text)
        if body_html:
            message.add_alternative(body_html, subtype="html")
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
            if settings.SMTP_USE_TLS:
                server.starttls(context=ssl.create_default_context())
            smtp_username = settings.SMTP_USER.strip() or settings.SMTP_FROM_EMAIL.strip()
            if settings.SMTP_USER or settings.SMTP_PASSWORD:
                if not smtp_username or not settings.SMTP_PASSWORD:
                    logger.error("email_delivery_failed provider=smtp recipient=%s reason=credentials_missing", recipient)
                    return False
                server.login(smtp_username, settings.SMTP_PASSWORD)
            server.send_message(message)
        logger.info("email_delivery_succeeded provider=smtp recipient=%s", recipient)
        return True
    except (OSError, smtplib.SMTPException, ValueError) as exc:
        logger.error("email_delivery_failed provider=smtp recipient=%s error_type=%s", recipient, type(exc).__name__)
        return False


def send_verification_email(to_email: str, otp: str) -> bool:
    app_name = escape("Smart Survey")
    body_text = (
        "Hello,\n\n"
        "Thank you for registering with Smart Survey.\n\n"
        f"Your email verification code is: {otp}\n\n"
        "This code expires in 10 minutes. Please do not share this code with anyone.\n\n"
        "If you did not request this verification, you can ignore this email.\n\n"
        "Regards,\nSmart Survey Team"
    )
    body_html = f"""<!doctype html>
<html lang="en">
  <head><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta charset="utf-8"></head>
  <body style="margin:0;background:#f2f7fb;font-family:Arial,Helvetica,sans-serif;color:#19374a">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f2f7fb;padding:28px 12px">
      <tr><td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#fff;border:1px solid #d7e5ee;border-radius:16px;overflow:hidden">
          <tr><td style="background:#e6f2f8;padding:22px 28px;color:#17658a;font-size:19px;font-weight:700">{app_name}</td></tr>
          <tr><td style="padding:28px">
            <h1 style="margin:0 0 16px;font-size:23px;line-height:1.3">Verify your email address</h1>
            <p style="margin:0 0 18px;font-size:15px;line-height:1.6">Hello,</p>
            <p style="margin:0 0 18px;font-size:15px;line-height:1.6">Thank you for registering with Smart Survey. Enter this verification code in the app:</p>
            <div style="margin:22px 0;padding:18px 12px;border:1px solid #c8deea;border-radius:12px;background:#f7fbfd;text-align:center;font-size:32px;letter-spacing:8px;font-weight:700;color:#155a7a">{otp}</div>
            <p style="margin:0 0 12px;font-size:14px;line-height:1.6"><strong>This code expires in 10 minutes.</strong> Please do not share it with anyone.</p>
            <p style="margin:0 0 22px;font-size:14px;line-height:1.6">If you did not request this verification, you can ignore this email.</p>
            <p style="margin:0;font-size:14px;line-height:1.6">Regards,<br>Smart Survey Team</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>"""
    return send_email(
        to_email,
        "Verify your Smart Survey email address",
        body_text,
        body_html,
    )


def send_password_reset_email(to_email: str, token: str) -> bool:
    reset_url = f"{settings.FRONTEND_URL}/reset-password?token={token}"
    body = (
        f"You requested a password reset for {settings.APP_NAME}.\n\n"
        f"Reset your password by visiting:\n{reset_url}\n\n"
        "This link expires in 1 hour. If you did not request this, ignore this email."
    )
    return send_email(to_email, "Reset your Smart Survey password", body)


def send_assignment_email(
    to_email: str,
    *,
    survey_title: str,
    assigned_area: Optional[str],
    due_date: Optional[str],
    instructions: Optional[str],
) -> bool:
    details = [f"A new survey assignment is ready: {survey_title}."]
    if assigned_area:
        details.append(f"Assigned area: {assigned_area}")
    if due_date:
        details.append(f"Deadline: {due_date}")
    if instructions:
        details.append(f"Instructions: {instructions}")
    details.append(f"Open your field workspace: {settings.FRONTEND_URL}/field")
    return send_email(to_email, "New SmartSurvey assignment", "\n\n".join(details))


def send_assignment_deadline_email(to_email: str, *, survey_title: str, due_date: str) -> bool:
    body = (
        f"The deadline for '{survey_title}' is approaching.\n\n"
        f"Deadline: {due_date}\n\n"
        f"Open your assignments: {settings.FRONTEND_URL}/assignments"
    )
    return send_email(to_email, "SmartSurvey assignment deadline reminder", body)


def send_approval_email(to_email: str) -> bool:
    return send_email(
        to_email,
        "Your SmartSurvey account is approved",
        f"Your account has been approved. Sign in to continue: {settings.FRONTEND_URL}/login",
    )
