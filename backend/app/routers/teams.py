from typing import List
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_current_user, require_roles
from app.db.session import get_db
from app.models.field_live import CollaboratorPermission, NotificationType, Team, TeamMember
from app.models.user import User, UserRole
from app.schemas.field_live import (
    PermissionGrantRequest,
    PermissionRead,
    TeamCreate,
    TeamMemberAdd,
    TeamMemberRead,
    TeamRead,
)
from app.services.audit_service import record_audit_log
from app.services.notification_service import create_notification

router = APIRouter(tags=["Teams & Permissions"])


def _to_team_read(team: Team) -> TeamRead:
    return TeamRead(
        id=team.id,
        name=team.name,
        description=team.description,
        created_at=team.created_at,
        members=[
            TeamMemberRead(
                id=m.id,
                user_id=m.user_id,
                role_in_team=m.role_in_team,
                joined_at=m.joined_at,
                full_name=m.user.profile.full_name if m.user and m.user.profile else None,
                email=m.user.email if m.user else None,
                user_role=m.user.role.value if m.user else None,
            )
            for m in team.members
        ],
    )


@router.post("/teams", response_model=TeamRead, status_code=status.HTTP_201_CREATED)
def create_team(
    payload: TeamCreate,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> TeamRead:
    existing = db.query(Team).filter(Team.name == payload.name.strip()).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Team name already exists")

    team = Team(
        name=payload.name.strip(),
        description=payload.description.strip() if payload.description else None,
        created_by=admin_user.id,
    )
    db.add(team)
    db.flush()
    record_audit_log(db, action="team.create", entity_type="team", entity_id=str(team.id), user_id=admin_user.id)
    db.commit()
    db.refresh(team)
    return _to_team_read(team)


@router.get("/teams", response_model=List[TeamRead])
def list_teams(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[TeamRead]:
    query = db.query(Team).options(joinedload(Team.members).joinedload(TeamMember.user).joinedload(User.profile))
    if current_user.role != UserRole.ADMIN:
        query = query.join(Team.members).filter(TeamMember.user_id == current_user.id)
    teams = query.order_by(Team.created_at.desc()).all()
    return [_to_team_read(t) for t in teams]


@router.post("/teams/{team_id}/members", response_model=TeamRead)
def add_team_member(
    team_id: uuid.UUID,
    payload: TeamMemberAdd,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> TeamRead:
    team = db.query(Team).filter(Team.id == team_id).first()
    if not team:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Team not found")

    user = db.query(User).filter(User.id == payload.user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    existing = (
        db.query(TeamMember)
        .filter(TeamMember.team_id == team_id, TeamMember.user_id == payload.user_id)
        .first()
    )
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="User is already in this team")

    db.add(TeamMember(team_id=team_id, user_id=payload.user_id, role_in_team=payload.role_in_team))
    create_notification(
        db,
        user_id=user.id,
        title="Added to Team",
        message=f"You have been added to team '{team.name}'.",
        notification_type=NotificationType.SYSTEM,
        link_url="/teams",
    )
    db.commit()

    refreshed = (
        db.query(Team)
        .options(joinedload(Team.members).joinedload(TeamMember.user).joinedload(User.profile))
        .filter(Team.id == team_id)
        .first()
    )
    return _to_team_read(refreshed)


@router.delete("/teams/{team_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_team_member(
    team_id: uuid.UUID,
    user_id: uuid.UUID,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> None:
    member = (
        db.query(TeamMember)
        .filter(TeamMember.team_id == team_id, TeamMember.user_id == user_id)
        .first()
    )
    if not member:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Team member not found")
    db.delete(member)
    db.commit()


@router.delete("/teams/{team_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_team(
    team_id: uuid.UUID,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> None:
    team = db.query(Team).filter(Team.id == team_id).first()
    if not team:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Team not found")
    db.delete(team)
    db.commit()


@router.post("/permissions", response_model=PermissionRead, status_code=status.HTTP_201_CREATED)
def grant_collaborator_permission(
    payload: PermissionGrantRequest,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> PermissionRead:
    user = db.query(User).options(joinedload(User.profile)).filter(User.id == payload.user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    existing = (
        db.query(CollaboratorPermission)
        .filter(
            CollaboratorPermission.user_id == payload.user_id,
            CollaboratorPermission.survey_id == payload.survey_id,
            CollaboratorPermission.permission_key == payload.permission_key,
        )
        .first()
    )
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Permission already granted")

    perm = CollaboratorPermission(
        user_id=payload.user_id,
        survey_id=payload.survey_id,
        team_id=payload.team_id,
        permission_key=payload.permission_key,
        granted_by=admin_user.id,
    )
    db.add(perm)
    create_notification(
        db,
        user_id=user.id,
        title="Permission Granted",
        message=f"You were granted '{payload.permission_key}' access.",
        notification_type=NotificationType.SYSTEM,
    )
    db.commit()
    db.refresh(perm)
    return PermissionRead(
        id=perm.id,
        user_id=perm.user_id,
        survey_id=perm.survey_id,
        team_id=perm.team_id,
        permission_key=perm.permission_key,
        created_at=perm.created_at,
        user_email=user.email,
        user_name=user.profile.full_name if user.profile else None,
    )


@router.get("/permissions", response_model=List[PermissionRead])
def list_permissions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[PermissionRead]:
    query = db.query(CollaboratorPermission).options(
        joinedload(CollaboratorPermission.user).joinedload(User.profile)
    )
    if current_user.role != UserRole.ADMIN:
        query = query.filter(CollaboratorPermission.user_id == current_user.id)
    rows = query.order_by(CollaboratorPermission.created_at.desc()).all()
    return [
        PermissionRead(
            id=p.id,
            user_id=p.user_id,
            survey_id=p.survey_id,
            team_id=p.team_id,
            permission_key=p.permission_key,
            created_at=p.created_at,
            user_email=p.user.email if p.user else None,
            user_name=p.user.profile.full_name if p.user and p.user.profile else None,
        )
        for p in rows
    ]


@router.delete("/permissions/{permission_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_permission(
    permission_id: uuid.UUID,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> None:
    perm = db.query(CollaboratorPermission).filter(CollaboratorPermission.id == permission_id).first()
    if not perm:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Permission not found")
    db.delete(perm)
    db.commit()
