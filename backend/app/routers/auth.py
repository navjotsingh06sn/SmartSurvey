from datetime import datetime, timedelta, timezone
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
import jwt
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    generate_email_otp,
    generate_secure_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.db.session import get_db
from app.models.user import AuthToken, TokenType, User, UserProfile, UserRole
from app.schemas.auth import (
    ForgotPasswordRequest,
    LoginRequest,
    MessageResponse,
    RefreshRequest,
    RegisterRequest,
    RegisterResponse,
    ResendVerificationRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserRead,
    VerifyEmailRequest,
)
from app.services.audit_service import record_audit_log
from app.services.email_service import send_password_reset_email, send_verification_email

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _issue_token_pair(db: Session, user: User) -> TokenResponse:
    access_token = create_access_token(subject=str(user.id), role=user.role.value)
    refresh_token = create_refresh_token(subject=str(user.id))
    db.add(
        AuthToken(
            user_id=user.id,
            token_hash=hash_token(refresh_token),
            token_type=TokenType.REFRESH,
            expires_at=_utc_now() + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
        )
    )
    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        user=UserRead.model_validate(user),
    )


@router.post("/register", response_model=RegisterResponse, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> RegisterResponse:
    email = payload.email.strip().lower()
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )

    has_any_user = db.query(User.id).first() is not None
    if payload.role == UserRole.ADMIN and has_any_user:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin accounts cannot be self-registered once the system is initialized",
        )

    is_first_admin = payload.role == UserRole.ADMIN and not has_any_user
    user = User(
        email=email,
        password_hash=hash_password(payload.password),
        role=payload.role,
        is_email_verified=False,
        is_approved=is_first_admin,
        is_active=True,
    )
    db.add(user)
    db.flush()

    profile = UserProfile(
        user_id=user.id,
        full_name=payload.full_name.strip(),
        phone=payload.phone,
        organization=payload.organization,
    )
    db.add(profile)

    otp = generate_email_otp()
    db.add(
        AuthToken(
            user_id=user.id,
            token_hash=hash_token(f"{email}:{otp}"),
            token_type=TokenType.EMAIL_VERIFICATION,
            expires_at=_utc_now() + timedelta(minutes=10),
        )
    )

    record_audit_log(
        db,
        action="user.register",
        entity_type="user",
        entity_id=str(user.id),
        user_id=user.id,
        details={"role": user.role.value, "auto_approved": is_first_admin},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    db.refresh(user)

    email_sent = send_verification_email(user.email, otp)

    approval_note = (
        "Your account is ready after email verification."
        if is_first_admin
        else "After verifying your email, an administrator must approve your account before login."
    )
    verification_email_sent = email_sent and settings.smtp_configured
    if verification_email_sent:
        registration_message = (
            f"Registration successful. Enter the 6-digit verification code sent to {user.email}. "
            f"The code expires in 10 minutes. {approval_note}"
        )
    elif settings.ENVIRONMENT == "development" and not settings.smtp_configured:
        registration_message = (
            "Registration successful. SMTP is not configured, so use the development code shown below "
            f"to verify {user.email}. {approval_note}"
        )
    else:
        registration_message = (
            "Your account was created, but the verification email could not be sent. "
            "Check the SMTP configuration and request a new code afterward."
        )
    return RegisterResponse(
        message=registration_message,
        user=UserRead.model_validate(user),
        verification_otp_dev=otp if settings.ENVIRONMENT == "development" and not settings.smtp_configured else None,
        verification_token_dev=otp if settings.ENVIRONMENT == "development" and not settings.smtp_configured else None,
        verification_email_sent=verification_email_sent,
    )


@router.post("/verify-email", response_model=MessageResponse)
def verify_email(payload: VerifyEmailRequest, db: Session = Depends(get_db)) -> MessageResponse:
    now = _utc_now()
    user = None
    token_record = None
    if payload.email and payload.otp:
        email = payload.email.strip().lower()
        user = db.query(User).filter(User.email == email).first()
        if user:
            token_record = (
                db.query(AuthToken)
                .filter(
                    AuthToken.user_id == user.id,
                    AuthToken.token_hash == hash_token(f"{email}:{payload.otp}"),
                    AuthToken.token_type == TokenType.EMAIL_VERIFICATION,
                    AuthToken.used_at.is_(None),
                    AuthToken.revoked_at.is_(None),
                    AuthToken.expires_at > now,
                    AuthToken.verification_attempts < 5,
                )
                .first()
            )
            if not token_record:
                active = (
                    db.query(AuthToken)
                    .filter(
                        AuthToken.user_id == user.id,
                        AuthToken.token_type == TokenType.EMAIL_VERIFICATION,
                        AuthToken.used_at.is_(None),
                        AuthToken.revoked_at.is_(None),
                        AuthToken.expires_at > now,
                    )
                    .order_by(AuthToken.created_at.desc())
                    .first()
                )
                if active:
                    active.verification_attempts += 1
                    if active.verification_attempts >= 5:
                        active.revoked_at = now
                    db.commit()
    elif payload.token and settings.ENVIRONMENT == "development":
        # Keep the development-only shortcut used by existing local setup scripts.
        candidates = (
            db.query(AuthToken, User)
            .join(User, User.id == AuthToken.user_id)
            .filter(
                AuthToken.token_type == TokenType.EMAIL_VERIFICATION,
                AuthToken.used_at.is_(None),
                AuthToken.revoked_at.is_(None),
                AuthToken.expires_at > now,
                AuthToken.verification_attempts < 5,
            )
            .all()
        )
        for candidate, candidate_user in candidates:
            if candidate.token_hash == hash_token(f"{candidate_user.email}:{payload.token}"):
                token_record, user = candidate, candidate_user
                break
    if not token_record:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid, expired, or locked verification code",
        )

    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    token_record.used_at = now
    user.is_email_verified = True
    record_audit_log(
        db,
        action="user.verify_email",
        entity_type="user",
        entity_id=str(user.id),
        user_id=user.id,
    )
    db.commit()
    return MessageResponse(message="Email verified successfully.")


@router.post("/resend-verification", response_model=MessageResponse)
def resend_verification(
    payload: ResendVerificationRequest,
    db: Session = Depends(get_db),
) -> MessageResponse:
    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()
    dev_token = None
    if user and not user.is_email_verified:
        now = _utc_now()
        db.query(AuthToken).filter(
            AuthToken.user_id == user.id,
            AuthToken.token_type == TokenType.EMAIL_VERIFICATION,
            AuthToken.used_at.is_(None),
            AuthToken.revoked_at.is_(None),
        ).update({"revoked_at": now})

        otp = generate_email_otp()
        db.add(
            AuthToken(
                user_id=user.id,
                token_hash=hash_token(f"{email}:{otp}"),
                token_type=TokenType.EMAIL_VERIFICATION,
                expires_at=now + timedelta(minutes=10),
            )
        )
        db.commit()
        email_sent = send_verification_email(user.email, otp)
        if settings.ENVIRONMENT == "development" and not email_sent:
            dev_token = otp

    return MessageResponse(
        message=(
            "If your account exists and is unverified, a new verification code has been sent. Check your email and spam folder."
            if user and not user.is_email_verified and email_sent
            else "Email delivery failed. Use the development code below to verify, or contact the administrator to fix SMTP."
            if user and not user.is_email_verified and settings.ENVIRONMENT == "development"
            else "If your account exists and is unverified, a verification code will be sent when email delivery is available."
        ),
        dev_token=dev_token,
        dev_otp=dev_token,
    )


@router.post("/login", response_model=TokenResponse)
def login(
    payload: LoginRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> TokenResponse:
    email = payload.email.strip().lower()
    user = (
        db.query(User)
        .options(joinedload(User.profile))
        .filter(User.email == email)
        .first()
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been deactivated. Contact an administrator.",
        )
    if not user.is_email_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Please verify your email address before signing in.",
        )
    if not user.is_approved:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is pending administrator approval.",
        )

    user.last_login_at = _utc_now()
    token_response = _issue_token_pair(db, user)
    record_audit_log(
        db,
        action="user.login",
        entity_type="user",
        entity_id=str(user.id),
        user_id=user.id,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return token_response


@router.post("/refresh", response_model=TokenResponse)
def refresh_tokens(payload: RefreshRequest, db: Session = Depends(get_db)) -> TokenResponse:
    try:
        decoded = decode_token(payload.refresh_token)
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token",
        )

    if decoded.get("type") != "refresh" or not decoded.get("sub"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token payload",
        )

    now = _utc_now()
    stored = (
        db.query(AuthToken)
        .filter(
            AuthToken.token_hash == hash_token(payload.refresh_token),
            AuthToken.token_type == TokenType.REFRESH,
            AuthToken.used_at.is_(None),
            AuthToken.revoked_at.is_(None),
            AuthToken.expires_at > now,
        )
        .first()
    )
    if not stored:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token has been revoked or expired",
        )

    try:
        subject_id = uuid.UUID(decoded["sub"])
    except (ValueError, TypeError, AttributeError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token subject",
        )

    user = (
        db.query(User)
        .options(joinedload(User.profile))
        .filter(User.id == subject_id, User.id == stored.user_id)
        .first()
    )
    if not user or not user.is_active or not user.is_approved or not user.is_email_verified:
        stored.revoked_at = now
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive or unapproved",
        )

    stored.used_at = now
    token_response = _issue_token_pair(db, user)
    db.commit()
    return token_response


@router.post("/logout", response_model=MessageResponse)
def logout(payload: RefreshRequest, db: Session = Depends(get_db)) -> MessageResponse:
    stored = (
        db.query(AuthToken)
        .filter(
            AuthToken.token_hash == hash_token(payload.refresh_token),
            AuthToken.token_type == TokenType.REFRESH,
            AuthToken.revoked_at.is_(None),
        )
        .first()
    )
    if stored:
        stored.revoked_at = _utc_now()
        db.commit()
    return MessageResponse(message="Logged out successfully.")


@router.post("/forgot-password", response_model=MessageResponse)
def forgot_password(
    payload: ForgotPasswordRequest,
    db: Session = Depends(get_db),
) -> MessageResponse:
    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()
    dev_token = None
    if user and user.is_active:
        now = _utc_now()
        db.query(AuthToken).filter(
            AuthToken.user_id == user.id,
            AuthToken.token_type == TokenType.PASSWORD_RESET,
            AuthToken.used_at.is_(None),
            AuthToken.revoked_at.is_(None),
        ).update({"revoked_at": now})

        raw_token = generate_secure_token()
        db.add(
            AuthToken(
                user_id=user.id,
                token_hash=hash_token(raw_token),
                token_type=TokenType.PASSWORD_RESET,
                expires_at=now + timedelta(hours=1),
            )
        )
        db.commit()
        send_password_reset_email(user.email, raw_token)
        if settings.ENVIRONMENT == "development" and not settings.smtp_configured:
            dev_token = raw_token

    return MessageResponse(
        message="If an account with that email exists, a password reset link has been sent.",
        dev_token=dev_token,
    )


@router.post("/reset-password", response_model=MessageResponse)
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)) -> MessageResponse:
    now = _utc_now()
    token_record = (
        db.query(AuthToken)
        .filter(
            AuthToken.token_hash == hash_token(payload.token),
            AuthToken.token_type == TokenType.PASSWORD_RESET,
            AuthToken.used_at.is_(None),
            AuthToken.revoked_at.is_(None),
            AuthToken.expires_at > now,
        )
        .first()
    )
    if not token_record:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset token",
        )

    user = db.query(User).filter(User.id == token_record.user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    user.password_hash = hash_password(payload.new_password)
    token_record.used_at = now
    db.query(AuthToken).filter(
        AuthToken.user_id == user.id,
        AuthToken.token_type == TokenType.REFRESH,
        AuthToken.revoked_at.is_(None),
    ).update({"revoked_at": now})

    record_audit_log(
        db,
        action="user.reset_password",
        entity_type="user",
        entity_id=str(user.id),
        user_id=user.id,
    )
    db.commit()
    return MessageResponse(message="Password has been reset successfully. You can now log in.")
