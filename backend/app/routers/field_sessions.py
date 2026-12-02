from datetime import datetime, timezone
from typing import List, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_current_user, require_roles
from app.db.session import get_db
from app.models.field_live import GpsLocation
from app.models.operations import AssignmentStatus, FieldSession, FieldSessionStatus, SurveyAssignment
from app.models.survey import SurveyStatus
from app.models.user import User, UserRole
from app.routers.live_tracking import tracking_manager
from app.schemas.operations import FieldSessionEnd, FieldSessionRead, FieldSessionStart
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/field-sessions", tags=["Field Sessions"])


def _to_session_read(s: FieldSession) -> FieldSessionRead:
    return FieldSessionRead(
        id=s.id,
        surveyor_id=s.surveyor_id,
        assignment_id=s.assignment_id,
        status=s.status,
        started_at=s.started_at,
        ended_at=s.ended_at,
        start_latitude=s.start_latitude,
        start_longitude=s.start_longitude,
        end_latitude=s.end_latitude,
        end_longitude=s.end_longitude,
        notes=s.notes,
        surveyor_name=s.surveyor.profile.full_name if s.surveyor and s.surveyor.profile else None,
        assignment_title=s.assignment.survey.title if s.assignment and s.assignment.survey else None,
        assigned_area=s.assignment.assigned_area if s.assignment else None,
    )


@router.get("/active", response_model=Optional[FieldSessionRead])
def get_active_session(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Optional[FieldSessionRead]:
    session = (
        db.query(FieldSession)
        .options(
            joinedload(FieldSession.surveyor).joinedload(User.profile),
            joinedload(FieldSession.assignment).joinedload(SurveyAssignment.survey),
        )
        .filter(
            FieldSession.surveyor_id == current_user.id,
            FieldSession.status == FieldSessionStatus.ACTIVE,
        )
        .first()
    )
    return _to_session_read(session) if session else None


@router.post("/start", response_model=FieldSessionRead, status_code=status.HTTP_201_CREATED)
def start_field_session(
    payload: FieldSessionStart,
    current_user: User = Depends(require_roles(UserRole.SURVEYOR)),
    db: Session = Depends(get_db),
) -> FieldSessionRead:
    existing = (
        db.query(FieldSession)
        .filter(
            FieldSession.surveyor_id == current_user.id,
            FieldSession.status == FieldSessionStatus.ACTIVE,
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have an active field session. End it before starting a new one.",
        )

    assignment = (
        db.query(SurveyAssignment)
        .options(joinedload(SurveyAssignment.survey))
        .filter(
            SurveyAssignment.id == payload.assignment_id,
            SurveyAssignment.surveyor_id == current_user.id,
        )
        .first()
    )
    if not assignment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assigned survey not found")
    if assignment.status not in (AssignmentStatus.PENDING, AssignmentStatus.IN_PROGRESS):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This assignment is no longer open")
    if not assignment.survey or assignment.survey.status != SurveyStatus.PUBLISHED:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This survey is not accepting responses")
    if payload.latitude is None or payload.longitude is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="GPS coordinates are required to start fieldwork")
    if assignment.status == AssignmentStatus.PENDING:
        assignment.status = AssignmentStatus.IN_PROGRESS

    session = FieldSession(
        surveyor_id=current_user.id,
        assignment_id=payload.assignment_id,
        status=FieldSessionStatus.ACTIVE,
        start_latitude=payload.latitude,
        start_longitude=payload.longitude,
        notes=payload.notes,
    )
    db.add(session)
    db.flush()

    record_audit_log(
        db,
        action="field_session.start",
        entity_type="field_session",
        entity_id=str(session.id),
        user_id=current_user.id,
    )
    db.commit()

    created = (
        db.query(FieldSession)
        .options(
            joinedload(FieldSession.surveyor).joinedload(User.profile),
            joinedload(FieldSession.assignment).joinedload(SurveyAssignment.survey),
        )
        .filter(FieldSession.id == session.id)
        .first()
    )
    return _to_session_read(created)


@router.post("/{session_id}/end", response_model=FieldSessionRead)
async def end_field_session(
    session_id: uuid.UUID,
    payload: FieldSessionEnd,
    current_user: User = Depends(require_roles(UserRole.SURVEYOR, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> FieldSessionRead:
    session = (
        db.query(FieldSession)
        .options(joinedload(FieldSession.surveyor).joinedload(User.profile))
        .filter(FieldSession.id == session_id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Field session not found")
    if current_user.role != UserRole.ADMIN and session.surveyor_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
    if session.status != FieldSessionStatus.ACTIVE:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Field session is not active")

    session.status = FieldSessionStatus.COMPLETED
    session.ended_at = datetime.now(timezone.utc)
    session.end_latitude = payload.latitude
    session.end_longitude = payload.longitude
    if payload.notes:
        session.notes = payload.notes

    db.query(GpsLocation).filter(GpsLocation.surveyor_id == session.surveyor_id).update(
        {"is_tracking": False}
    )

    record_audit_log(
        db,
        action="field_session.end",
        entity_type="field_session",
        entity_id=str(session.id),
        user_id=current_user.id,
    )
    db.commit()
    db.refresh(session)
    await tracking_manager.broadcast_to_watchers(
        {
            "type": "session_ended",
            "surveyor_id": str(session.surveyor_id),
            "field_session_id": str(session.id),
        }
    )
    return _to_session_read(session)


@router.get("", response_model=List[FieldSessionRead])
def list_field_sessions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[FieldSessionRead]:
    query = db.query(FieldSession).options(joinedload(FieldSession.surveyor).joinedload(User.profile))
    if current_user.role != UserRole.ADMIN:
        query = query.filter(FieldSession.surveyor_id == current_user.id)
    rows = (
        query.options(joinedload(FieldSession.assignment).joinedload(SurveyAssignment.survey))
        .order_by(FieldSession.started_at.desc())
        .limit(50)
        .all()
    )
    return [_to_session_read(r) for r in rows]
