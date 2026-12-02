from datetime import datetime, timezone
from typing import List, Union
import uuid

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.audit import AuditLog
from app.models.operations import (
    AssignmentStatus,
    FieldSession,
    FieldSessionStatus,
    SurveyAssignment,
    SurveyResponse,
)
from app.models.survey import Survey, SurveyStatus
from app.models.user import User, UserRole
from app.schemas.dashboard import (
    ActivityItem,
    AdminDashboardSummary,
    CollaboratorDashboardSummary,
    StatusCount,
    SurveyorDashboardSummary,
)

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


def _fetch_recent_activities(
    db: Session,
    *,
    user_id: uuid.UUID | None = None,
    limit: int = 10,
) -> List[ActivityItem]:
    query = db.query(AuditLog, User).outerjoin(User, AuditLog.user_id == User.id).options(joinedload(User.profile))
    if user_id is not None:
        query = query.filter(AuditLog.user_id == user_id)
    rows = query.order_by(AuditLog.created_at.desc()).limit(limit).all()

    items: List[ActivityItem] = []
    for log, actor in rows:
        items.append(
            ActivityItem(
                id=log.id,
                action=log.action,
                entity_type=log.entity_type,
                entity_id=log.entity_id,
                actor_email=actor.email if actor else None,
                actor_name=actor.profile.full_name if actor and actor.profile else None,
                details=log.details,
                created_at=log.created_at,
            )
        )
    return items


@router.get(
    "/summary",
    response_model=Union[AdminDashboardSummary, SurveyorDashboardSummary, CollaboratorDashboardSummary],
)
def get_dashboard_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role == UserRole.ADMIN:
        total_users = db.query(func.count(User.id)).scalar() or 0
        total_surveyors = (
            db.query(func.count(User.id)).filter(User.role == UserRole.SURVEYOR).scalar() or 0
        )
        total_collaborators = (
            db.query(func.count(User.id)).filter(User.role == UserRole.COLLABORATOR).scalar() or 0
        )
        pending_approvals = (
            db.query(func.count(User.id)).filter(User.is_approved.is_(False)).scalar() or 0
        )

        total_surveys = db.query(func.count(Survey.id)).scalar() or 0
        active_surveys = (
            db.query(func.count(Survey.id)).filter(Survey.status == SurveyStatus.PUBLISHED).scalar() or 0
        )
        draft_surveys = (
            db.query(func.count(Survey.id)).filter(Survey.status == SurveyStatus.DRAFT).scalar() or 0
        )
        closed_surveys = (
            db.query(func.count(Survey.id)).filter(Survey.status == SurveyStatus.CLOSED).scalar() or 0
        )

        pending_assignments = (
            db.query(func.count(SurveyAssignment.id))
            .filter(SurveyAssignment.status.in_([AssignmentStatus.PENDING, AssignmentStatus.IN_PROGRESS]))
            .scalar()
            or 0
        )
        completed_assignments = (
            db.query(func.count(SurveyAssignment.id))
            .filter(SurveyAssignment.status == AssignmentStatus.COMPLETED)
            .scalar()
            or 0
        )
        now_utc = datetime.now(timezone.utc)
        overdue_assignments = (
            db.query(func.count(SurveyAssignment.id))
            .filter(
                SurveyAssignment.status.in_([AssignmentStatus.PENDING, AssignmentStatus.IN_PROGRESS]),
                SurveyAssignment.due_date.isnot(None),
                SurveyAssignment.due_date < now_utc,
            )
            .scalar()
            or 0
        )
        total_responses = db.query(func.count(SurveyResponse.id)).scalar() or 0
        active_field_sessions = (
            db.query(func.count(FieldSession.id))
            .filter(FieldSession.status == FieldSessionStatus.ACTIVE)
            .scalar()
            or 0
        )

        return AdminDashboardSummary(
            total_users=total_users,
            total_surveyors=total_surveyors,
            total_collaborators=total_collaborators,
            pending_approvals=pending_approvals,
            total_surveys=total_surveys,
            active_surveys=active_surveys,
            draft_surveys=draft_surveys,
            closed_surveys=closed_surveys,
            pending_assignments=pending_assignments,
            completed_assignments=completed_assignments,
            overdue_assignments=overdue_assignments,
            total_responses=total_responses,
            active_field_sessions=active_field_sessions,
            survey_status_breakdown=[
                StatusCount(name="Published", value=active_surveys),
                StatusCount(name="Draft", value=draft_surveys),
                StatusCount(name="Closed", value=closed_surveys),
            ],
            recent_activities=_fetch_recent_activities(db, limit=12),
        )

    published_count = (
        db.query(func.count(Survey.id)).filter(Survey.status == SurveyStatus.PUBLISHED).scalar() or 0
    )

    if current_user.role == UserRole.SURVEYOR:
        assigned_total = (
            db.query(func.count(SurveyAssignment.id))
            .filter(SurveyAssignment.surveyor_id == current_user.id)
            .scalar()
            or 0
        )
        pending_total = (
            db.query(func.count(SurveyAssignment.id))
            .filter(
                SurveyAssignment.surveyor_id == current_user.id,
                SurveyAssignment.status.in_([AssignmentStatus.PENDING, AssignmentStatus.IN_PROGRESS]),
            )
            .scalar()
            or 0
        )
        completed_total = (
            db.query(func.count(SurveyAssignment.id))
            .filter(
                SurveyAssignment.surveyor_id == current_user.id,
                SurveyAssignment.status == AssignmentStatus.COMPLETED,
            )
            .scalar()
            or 0
        )
        return SurveyorDashboardSummary(
            assigned_surveys=assigned_total,
            pending_assignments=pending_total,
            completed_assignments=completed_total,
            published_surveys_available=published_count,
            recent_activities=_fetch_recent_activities(db, user_id=current_user.id, limit=8),
        )

    total_responses = db.query(func.count(SurveyResponse.id)).scalar() or 0
    return CollaboratorDashboardSummary(
        accessible_surveys=published_count,
        active_surveys=published_count,
        total_responses=total_responses,
        recent_activities=_fetch_recent_activities(db, user_id=current_user.id, limit=8),
    )
