from datetime import datetime
from typing import Optional
import uuid
from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

from app.models.user import UserRole


class UserProfileRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    full_name: str
    phone: Optional[str] = None
    organization: Optional[str] = None
    job_title: Optional[str] = None
    bio: Optional[str] = None
    avatar_url: Optional[str] = None


class UserProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    phone: Optional[str] = Field(default=None, max_length=30)
    organization: Optional[str] = Field(default=None, max_length=150)
    job_title: Optional[str] = Field(default=None, max_length=150)
    bio: Optional[str] = Field(default=None, max_length=1000)


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    role: UserRole
    is_email_verified: bool
    is_approved: bool
    is_active: bool
    created_at: datetime
    last_login_at: Optional[datetime] = None
    profile: Optional[UserProfileRead] = None


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=150)
    role: UserRole = UserRole.SURVEYOR
    phone: Optional[str] = Field(default=None, max_length=30)
    organization: Optional[str] = Field(default=None, max_length=150)


class RegisterResponse(BaseModel):
    message: str
    user: UserRead
    verification_otp_dev: Optional[str] = None
    # Compatibility with existing local setup scripts.
    verification_token_dev: Optional[str] = None
    verification_email_sent: bool = True


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserRead


class RefreshRequest(BaseModel):
    refresh_token: str


class VerifyEmailRequest(BaseModel):
    email: Optional[EmailStr] = None
    otp: Optional[str] = Field(default=None, pattern=r"^\d{6}$")
    token: Optional[str] = None

    @model_validator(mode="after")
    def require_email_and_otp_or_legacy_token(self):
        if self.email and self.otp:
            return self
        if self.token:
            return self
        raise ValueError("Email and 6-digit OTP are required")


class ResendVerificationRequest(BaseModel):
    email: EmailStr


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str = Field(min_length=8, max_length=128)


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class AdminUserUpdateRequest(BaseModel):
    role: Optional[UserRole] = None
    is_approved: Optional[bool] = None
    is_active: Optional[bool] = None
    is_email_verified: Optional[bool] = None


class MessageResponse(BaseModel):
    message: str
    dev_token: Optional[str] = None
    dev_otp: Optional[str] = None
