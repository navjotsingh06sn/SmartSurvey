from email.message import EmailMessage
import logging
import smtplib
import ssl
from typing import Optional

import httpx

from app.core.config import settings

logger = logging.getLogger("smart_survey.email")


def send_email(to_email: str, subject: str, body_text: str) -> bool:
    """Send a transactional message through the selected email provider."""
    if settings.EMAIL_PROVIDER.strip().lower() == "brevo":
        if not settings.brevo_configured:
            if settings.ENVIRONMENT == "development":
                logger.info("[DEV EMAIL] To: %s | Subject: %s | Body:\n%s", to_email, subject, body_text)
                return True
            logger.error("Brevo email API is not configured; email to %s was not sent", to_email)
            return False

        try:
            response = httpx.post(
                "https://api.brevo.com/v3/smtp/email",
                headers={
                    "accept": "application/json",
                    "api-key": settings.BREVO_API_KEY,
                    "content-type": "application/json",
                },
                json={
                    "sender": {
                        "email": settings.brevo_sender_email,
                        "name": settings.BREVO_SENDER_NAME.strip() or settings.APP_NAME,
                    },
                    "to": [{"email": to_email}],
                    "subject": subject,
                    "textContent": body_text,
                },
                timeout=15,
            )
            response.raise_for_status()
            return True
        except httpx.HTTPError as exc:
            logger.error("Brevo email API delivery failed for %s: %s", to_email, exc)
            return False

    if not settings.smtp_configured:
        if settings.ENVIRONMENT == "development" and not settings.SMTP_HOST:
            logger.info("[DEV EMAIL] To: %s | Subject: %s | Body:\n%s", to_email, subject, body_text)
            return True
        logger.error("SMTP is not configured; email to %s was not sent", to_email)
        return False

    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = settings.SMTP_FROM_EMAIL
    message["To"] = to_email
    message.set_content(body_text)

    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
            if settings.SMTP_USE_TLS:
                server.starttls(context=ssl.create_default_context())
            smtp_username = settings.SMTP_USER.strip() or settings.SMTP_FROM_EMAIL.strip()
            if settings.SMTP_USER or settings.SMTP_PASSWORD:
                if not smtp_username or not settings.SMTP_PASSWORD:
                    logger.error("SMTP password and a valid SMTP username (or sender address) are required")
                    return False
                server.login(smtp_username, settings.SMTP_PASSWORD)
            server.send_message(message)
        return True
    except (OSError, smtplib.SMTPException) as exc:
        logger.error("SMTP delivery failed for %s: %s", to_email, exc)
        return False


def send_verification_email(to_email: str, otp: str) -> bool:
    body = (
        f"Welcome to {settings.APP_NAME}!\n\n"
        f"Your email verification code is: {otp}\n\n"
        "Enter this 6-digit code in SmartSurvey to verify your email. "
        "The code expires in 10 minutes. If you did not create this account, ignore this email."
    )
    return send_email(to_email, "Your SmartSurvey verification code", body)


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
