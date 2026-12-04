from typing import List, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_current_user, require_roles
from app.core.security import hash_password, verify_password
from app.db.session import get_db
from app.models.field_live import NotificationType
from app.models.user import User, UserProfile, UserRole
from app.schemas.auth import (
    AdminUserUpdateRequest,
    ChangePasswordRequest,
    MessageResponse,
    UserProfileUpdate,
    UserRead,
)
from app.services.audit_service import record_audit_log
from app.services.email_service import send_approval_email
from app.services.notification_service import create_notification

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("/me", response_model=UserRead)
def get_my_profile(current_user: User = Depends(get_current_user)) -> UserRead:
    return UserRead.model_validate(current_user)


@router.patch("/me", response_model=UserRead)
def update_my_profile(
    payload: UserProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserRead:
    profile = current_user.profile
    if not profile:
        profile = UserProfile(user_id=current_user.id, full_name=payload.full_name or current_user.email)
        db.add(profile)

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(profile, field, value.strip() if isinstance(value, str) else value)

    record_audit_log(
        db,
        action="user.update_profile",
        entity_type="user",
        entity_id=str(current_user.id),
        user_id=current_user.id,
    )
    db.commit()
    db.refresh(current_user)
    return UserRead.model_validate(current_user)


@router.post("/me/change-password", response_model=MessageResponse)
def change_my_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect",
        )
    current_user.password_hash = hash_password(payload.new_password)
    record_audit_log(
        db,
        action="user.change_password",
        entity_type="user",
        entity_id=str(current_user.id),
        user_id=current_user.id,
    )
    db.commit()
    return MessageResponse(message="Password updated successfully.")


@router.get("", response_model=List[UserRead])
def list_users(
    role: Optional[UserRole] = Query(default=None),
    is_approved: Optional[bool] = Query(default=None),
    search: Optional[str] = Query(default=None),
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> List[UserRead]:
    # Keep admin account details out of the account management list and its API response.
    query = db.query(User).options(joinedload(User.profile)).filter(User.role != UserRole.ADMIN)
    if role is not None:
        query = query.filter(User.role == role)
    if is_approved is not None:
        query = query.filter(User.is_approved == is_approved)
    if search:
        pattern = f"%{search.strip()}%"
        query = query.outerjoin(User.profile).filter(
            or_(User.email.ilike(pattern), UserProfile.full_name.ilike(pattern))
        )
    users = query.order_by(User.created_at.desc()).all()
    return [UserRead.model_validate(u) for u in users]


@router.post("/{user_id}/approve", response_model=UserRead)
async def approve_user(
    user_id: uuid.UUID,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> UserRead:
    user = db.query(User).options(joinedload(User.profile)).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if user.role == UserRole.ADMIN:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    user.is_approved = True
    record_audit_log(
        db,
        action="user.approve",
        entity_type="user",
        entity_id=str(user.id),
        user_id=admin_user.id,
        details={"approved_user_email": user.email},
    )
    create_notification(
        db,
        user_id=user.id,
        title="Account Approved",
        message="Your account has been approved by an administrator.",
        notification_type=NotificationType.ACCOUNT_APPROVAL,
        link_url="/dashboard",
    )
    db.commit()
    db.refresh(user)
    await send_approval_email(user.email)
    return UserRead.model_validate(user)


@router.patch("/{user_id}", response_model=UserRead)
def admin_update_user(
    user_id: uuid.UUID,
    payload: AdminUserUpdateRequest,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> UserRead:
    user = db.query(User).options(joinedload(User.profile)).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if user.role == UserRole.ADMIN:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if user.id == admin_user.id and payload.is_active is False:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot deactivate your own admin account",
        )

    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(user, field, value)

    record_audit_log(
        db,
        action="user.admin_update",
        entity_type="user",
        entity_id=str(user.id),
        user_id=admin_user.id,
        details=updates,
    )
    db.commit()
    db.refresh(user)
    return UserRead.model_validate(user)


@router.delete("/{user_id}", response_model=MessageResponse)
def delete_user(
    user_id: uuid.UUID,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> MessageResponse:
    user = db.query(User).filter(User.id == user_id).first()
    if not user or user.role == UserRole.ADMIN:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    deleted_email = user.email
    record_audit_log(
        db,
        action="user.delete",
        entity_type="user",
        entity_id=str(user.id),
        user_id=admin_user.id,
        details={"deleted_user_email": deleted_email, "deleted_user_role": user.role.value},
    )
    db.delete(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This account is linked to existing survey records and cannot be deleted. Deactivate it instead.",
        ) from exc
    return MessageResponse(message="User account deleted successfully.")
