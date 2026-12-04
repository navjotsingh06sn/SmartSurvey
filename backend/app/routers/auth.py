from datetime import datetime, timedelta, timezone
import hmac
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
import jwt
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    generate_email_otp,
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


def _generate_unique_email_otp(db: Session, email: str) -> str:
    for _ in range(20):
        otp = generate_email_otp()
        token_hash = hash_token(f"{email}:{otp}")
        if not db.query(AuthToken.id).filter(AuthToken.token_hash == token_hash).first():
            return otp
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Unable to create a verification code right now. Please retry shortly.",
    )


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
async def register(
    payload: RegisterRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> RegisterResponse:
    email = payload.email.strip().lower()
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists. If it is awaiting verification, use Resend code.",
        )
    if payload.role == UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin accounts cannot be created through public registration. Contact an administrator.",
        )

    user = User(
        email=email,
        password_hash=hash_password(payload.password),
        role=payload.role,
        is_email_verified=False,
        is_approved=False,
        is_active=True,
    )
    db.add(user)
    try:
        db.flush()
        db.add(
            UserProfile(
                user_id=user.id,
                full_name=payload.full_name.strip(),
                phone=payload.phone,
                organization=payload.organization,
            )
        )
        record_audit_log(
            db,
            action="user.register",
            entity_type="user",
            entity_id=str(user.id),
            user_id=user.id,
            details={"role": user.role.value, "auto_approved": False},
            ip_address=request.client.host if request.client else None,
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists. If it is awaiting verification, use Resend code.",
        ) from exc
    db.refresh(user)

    now = _utc_now()
    otp = _generate_unique_email_otp(db, email)
    token_record = AuthToken(
        user_id=user.id,
        token_hash=hash_token(f"{email}:{otp}"),
        token_type=TokenType.EMAIL_VERIFICATION,
        expires_at=now + timedelta(minutes=10),
    )
    db.add(token_record)
    db.commit()

    email_sent = await send_verification_email(user.email, otp)
    if not email_sent:
        token_record.revoked_at = _utc_now()
        db.commit()
        error_status = status.HTTP_503_SERVICE_UNAVAILABLE if not settings.brevo_configured else status.HTTP_502_BAD_GATEWAY
        raise HTTPException(
            status_code=error_status,
            detail="Your account was created, but Brevo could not deliver the verification email. Check the Brevo API key, verified sender, and transactional email status, then use Resend code.",
        )

    approval_note = "After verifying your email, an administrator must approve your account before login."
    return RegisterResponse(
        message=(
            f"Verification code sent successfully to your email address. It expires in 10 minutes. "
            f"{approval_note}"
        ),
        user=UserRead.model_validate(user),
        verification_email_sent=True,
    )


@router.post("/verify-email", response_model=MessageResponse)
def verify_email(payload: VerifyEmailRequest, db: Session = Depends(get_db)) -> MessageResponse:
    now = _utc_now()
    user = None
    token_record = None

    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email).with_for_update().first()
    if user and not user.is_email_verified:
        token_record = (
            db.query(AuthToken)
            .filter(
                AuthToken.user_id == user.id,
                AuthToken.token_type == TokenType.EMAIL_VERIFICATION,
                AuthToken.used_at.is_(None),
                AuthToken.revoked_at.is_(None),
            )
            .order_by(AuthToken.created_at.desc())
            .with_for_update()
            .first()
        )
        submitted_hash = hash_token(f"{email}:{payload.otp}")
        if token_record and token_record.expires_at > now and token_record.verification_attempts < 5:
            if hmac.compare_digest(token_record.token_hash, submitted_hash):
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
            token_record.verification_attempts += 1
            if token_record.verification_attempts >= 5:
                token_record.revoked_at = now
            db.commit()

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Invalid, expired, or locked verification code",
    )


@router.post("/resend-verification", response_model=MessageResponse)
async def resend_verification(
    payload: ResendVerificationRequest,
    db: Session = Depends(get_db),
) -> MessageResponse:
    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email).with_for_update().first()
    generic_message = "If your account exists and is unverified, a new verification code has been sent. Check your email and spam folder."
    if not user or user.is_email_verified:
        return MessageResponse(message=generic_message)

    if not settings.brevo_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Email verification is temporarily unavailable. Please contact the administrator.",
        )

    now = _utc_now()
    hour_ago = now - timedelta(hours=1)
    recent_count = (
        db.query(func.count(AuthToken.id))
        .filter(
            AuthToken.user_id == user.id,
            AuthToken.token_type == TokenType.EMAIL_VERIFICATION,
            AuthToken.created_at >= hour_ago,
        )
        .scalar()
        or 0
    )
    if recent_count >= 5:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many verification emails were requested. Try again in an hour.",
            headers={"Retry-After": "3600"},
        )

    latest_active = (
        db.query(AuthToken)
        .filter(
            AuthToken.user_id == user.id,
            AuthToken.token_type == TokenType.EMAIL_VERIFICATION,
            AuthToken.used_at.is_(None),
            AuthToken.revoked_at.is_(None),
        )
        .order_by(AuthToken.created_at.desc())
        .with_for_update()
        .first()
    )
    if latest_active and latest_active.created_at > now - timedelta(seconds=60):
        remaining = max(1, 60 - int((now - latest_active.created_at).total_seconds()))
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Please wait {remaining} seconds before requesting another code.",
            headers={"Retry-After": str(remaining)},
        )

    otp = _generate_unique_email_otp(db, email)
    email_sent = await send_verification_email(user.email, otp)
    if not email_sent:
        # Record failed sends for the per-account hourly limit without invalidating
        # the previously delivered code.
        db.add(
            AuthToken(
                user_id=user.id,
                token_hash=hash_token(f"{email}:{otp}"),
                token_type=TokenType.EMAIL_VERIFICATION,
                expires_at=now + timedelta(minutes=10),
                revoked_at=now,
            )
        )
        db.commit()
        error_status = status.HTTP_503_SERVICE_UNAVAILABLE if not settings.brevo_configured else status.HTTP_502_BAD_GATEWAY
        raise HTTPException(
            status_code=error_status,
            detail="Brevo could not send the verification email. Your current code remains valid. Check the Brevo API key, verified sender, and transactional email status, then retry.",
        )

    db.query(AuthToken).filter(
        AuthToken.user_id == user.id,
        AuthToken.token_type == TokenType.EMAIL_VERIFICATION,
        AuthToken.used_at.is_(None),
        AuthToken.revoked_at.is_(None),
    ).update({"revoked_at": now}, synchronize_session=False)
    db.add(
        AuthToken(
            user_id=user.id,
            token_hash=hash_token(f"{email}:{otp}"),
            token_type=TokenType.EMAIL_VERIFICATION,
            expires_at=now + timedelta(minutes=10),
        )
    )
    db.commit()

    return MessageResponse(message=generic_message)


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
async def forgot_password(
    payload: ForgotPasswordRequest,
    db: Session = Depends(get_db),
) -> MessageResponse:
    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()
    if user and user.is_active:
        now = _utc_now()
        db.query(AuthToken).filter(
            AuthToken.user_id == user.id,
            AuthToken.token_type == TokenType.PASSWORD_RESET,
            AuthToken.used_at.is_(None),
            AuthToken.revoked_at.is_(None),
        ).update({"revoked_at": now})

        otp = _generate_unique_email_otp(db, email)
        db.add(
            AuthToken(
                user_id=user.id,
                token_hash=hash_token(f"{email}:{otp}"),
                token_type=TokenType.PASSWORD_RESET,
                expires_at=now + timedelta(minutes=10),
            )
        )
        db.commit()
        email_sent = await send_password_reset_email(user.email, otp)
        if not email_sent:
            db.query(AuthToken).filter(
                AuthToken.user_id == user.id,
                AuthToken.token_type == TokenType.PASSWORD_RESET,
                AuthToken.used_at.is_(None),
                AuthToken.revoked_at.is_(None),
            ).update({"revoked_at": _utc_now()}, synchronize_session=False)
            db.commit()
            error_status = status.HTTP_503_SERVICE_UNAVAILABLE if not settings.brevo_configured else status.HTTP_502_BAD_GATEWAY
            raise HTTPException(
                status_code=error_status,
                detail="Brevo could not send the password reset email. Check the Brevo API key, verified sender, and transactional email status, then retry.",
            )

    return MessageResponse(
        message="If an account with that email exists, a password reset code has been sent. It expires in 10 minutes.",
    )


@router.post("/reset-password", response_model=MessageResponse)
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)) -> MessageResponse:
    now = _utc_now()
    token_query = db.query(AuthToken).filter(
        AuthToken.token_type == TokenType.PASSWORD_RESET,
        AuthToken.used_at.is_(None),
        AuthToken.revoked_at.is_(None),
        AuthToken.expires_at > now,
        AuthToken.verification_attempts < 5,
    )
    if payload.email and payload.otp:
        email = payload.email.strip().lower()
        user = db.query(User).filter(User.email == email).first()
        token_record = None
        if user:
            token_record = token_query.filter(AuthToken.user_id == user.id).order_by(
                AuthToken.created_at.desc()
            ).with_for_update().first()
        if token_record:
            submitted_hash = hash_token(f"{email}:{payload.otp}")
            if not hmac.compare_digest(token_record.token_hash, submitted_hash):
                token_record.verification_attempts += 1
                if token_record.verification_attempts >= 5:
                    token_record.revoked_at = now
                db.commit()
                token_record = None
    else:
        token_record = token_query.filter(AuthToken.token_hash == hash_token(payload.token)).first()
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
