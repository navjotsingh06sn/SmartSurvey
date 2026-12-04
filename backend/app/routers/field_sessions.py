from datetime import datetime, timezone
from typing import List, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_current_user, require_roles
from app.db.session import get_db
from app.models.field_live import GpsLocation, GpsLocationHistory
from app.models.operations import AssignmentStatus, FieldSession, FieldSessionStatus, SurveyAssignment
from app.models.survey import SurveyStatus
from app.models.user import User, UserRole
from app.routers.live_tracking import distance_between_coordinates, tracking_manager
from app.schemas.operations import FieldSessionEnd, FieldSessionRead, FieldSessionStart
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/field-sessions", tags=["Field Sessions"])
OPEN_SESSION_STATUSES = (FieldSessionStatus.ACTIVE, FieldSessionStatus.PAUSED)


def _duration_seconds(session: FieldSession, now: Optional[datetime] = None) -> int:
    ended = session.ended_at or now or datetime.now(timezone.utc)
    total = max(0, int((ended - session.started_at).total_seconds()))
    paused_seconds = session.paused_duration_seconds or 0
    if session.status == FieldSessionStatus.PAUSED and session.paused_at:
        paused_seconds += max(0, int((ended - session.paused_at).total_seconds()))
    return max(0, total - paused_seconds)


def _to_session_read(s: FieldSession) -> FieldSessionRead:
    return FieldSessionRead(
        id=s.id,
        surveyor_id=s.surveyor_id,
        survey_id=s.survey_id or (s.assignment.survey_id if s.assignment else None),
        assignment_id=s.assignment_id,
        status=s.status,
        started_at=s.started_at,
        ended_at=s.ended_at,
        paused_at=s.paused_at,
        resumed_at=s.resumed_at,
        start_latitude=s.start_latitude,
        start_longitude=s.start_longitude,
        end_latitude=s.end_latitude,
        end_longitude=s.end_longitude,
        total_distance_meters=s.total_distance_meters or 0,
        duration_seconds=_duration_seconds(s),
        updated_at=s.updated_at,
        notes=s.notes,
        surveyor_name=s.surveyor.profile.full_name if s.surveyor and s.surveyor.profile else None,
        assignment_title=s.assignment.survey.title if s.assignment and s.assignment.survey else None,
        assigned_area=s.assignment.assigned_area if s.assignment else None,
    )


def _get_owned_session(db: Session, session_id: uuid.UUID, current_user: User) -> FieldSession:
    session = (
        db.query(FieldSession)
        .options(
            joinedload(FieldSession.surveyor).joinedload(User.profile),
            joinedload(FieldSession.assignment).joinedload(SurveyAssignment.survey),
        )
        .filter(FieldSession.id == session_id)
        .first()
    )
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Field session not found")
    if current_user.role != UserRole.ADMIN and session.surveyor_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
    return session


def _set_location_row(
    db: Session,
    *,
    surveyor_id: uuid.UUID,
    session_id: uuid.UUID,
    latitude: float,
    longitude: float,
    accuracy_meters: Optional[float],
    is_tracking: bool,
    recorded_at: datetime,
) -> None:
    location = db.query(GpsLocation).filter(GpsLocation.surveyor_id == surveyor_id).first()
    if location is None:
        location = GpsLocation(
            surveyor_id=surveyor_id,
            field_session_id=session_id,
            latitude=latitude,
            longitude=longitude,
            accuracy_meters=accuracy_meters,
            is_tracking=is_tracking,
            recorded_at=recorded_at,
        )
        db.add(location)
    else:
        location.field_session_id = session_id
        location.latitude = latitude
        location.longitude = longitude
        location.accuracy_meters = accuracy_meters
        location.is_tracking = is_tracking
        location.recorded_at = recorded_at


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
            FieldSession.status.in_(OPEN_SESSION_STATUSES),
        )
        .order_by(FieldSession.started_at.desc())
        .first()
    )
    return _to_session_read(session) if session else None


@router.post("/start", response_model=FieldSessionRead, status_code=status.HTTP_201_CREATED)
async def start_field_session(
    payload: FieldSessionStart,
    current_user: User = Depends(require_roles(UserRole.SURVEYOR)),
    db: Session = Depends(get_db),
) -> FieldSessionRead:
    existing = (
        db.query(FieldSession)
        .filter(
            FieldSession.surveyor_id == current_user.id,
            FieldSession.status.in_(OPEN_SESSION_STATUSES),
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have an active or paused field session. Resume or end it before starting another.",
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
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A current GPS fix is required to start fieldwork")
    if (payload.latitude is None) != (payload.longitude is None):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Both GPS coordinates are required")
    if payload.accuracy_meters is not None and payload.accuracy_meters > 100:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="GPS accuracy is too low; wait for a more accurate fix")

    now = datetime.now(timezone.utc)
    if assignment.status == AssignmentStatus.PENDING:
        assignment.status = AssignmentStatus.IN_PROGRESS

    session = FieldSession(
        surveyor_id=current_user.id,
        survey_id=assignment.survey_id,
        assignment_id=payload.assignment_id,
        status=FieldSessionStatus.ACTIVE,
        started_at=now,
        updated_at=now,
        start_latitude=payload.latitude,
        start_longitude=payload.longitude,
        notes=payload.notes,
    )
    db.add(session)
    db.flush()
    db.add(
        GpsLocationHistory(
            surveyor_id=current_user.id,
            field_session_id=session.id,
            latitude=payload.latitude,
            longitude=payload.longitude,
            accuracy_meters=payload.accuracy_meters,
            recorded_at=now,
        )
    )
    _set_location_row(
        db,
        surveyor_id=current_user.id,
        session_id=session.id,
        latitude=payload.latitude,
        longitude=payload.longitude,
        accuracy_meters=payload.accuracy_meters,
        is_tracking=True,
        recorded_at=now,
    )

    record_audit_log(
        db,
        action="field_session.start",
        entity_type="field_session",
        entity_id=str(session.id),
        user_id=current_user.id,
    )
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have an active or paused field session. Resume or end it before starting another.",
        )

    created = (
        db.query(FieldSession)
        .options(
            joinedload(FieldSession.surveyor).joinedload(User.profile),
            joinedload(FieldSession.assignment).joinedload(SurveyAssignment.survey),
        )
        .filter(FieldSession.id == session.id)
        .first()
    )
    await tracking_manager.broadcast_to_watchers(
        {
            "type": "location_update",
            "surveyor_id": str(current_user.id),
            "surveyor_name": current_user.profile.full_name if current_user.profile else current_user.email,
            "surveyor_email": current_user.email,
            "field_session_id": str(session.id),
            "latitude": payload.latitude,
            "longitude": payload.longitude,
            "accuracy_meters": payload.accuracy_meters,
            "is_tracking": True,
            "recorded_at": now.isoformat(),
            "accepted": True,
        }
    )
    return _to_session_read(created)


@router.post("/{session_id}/pause", response_model=FieldSessionRead)
async def pause_field_session(
    session_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.SURVEYOR)),
    db: Session = Depends(get_db),
) -> FieldSessionRead:
    session = _get_owned_session(db, session_id, current_user)
    if session.status != FieldSessionStatus.ACTIVE:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Only an active session can be paused")

    now = datetime.now(timezone.utc)
    session.status = FieldSessionStatus.PAUSED
    session.paused_at = now
    session.updated_at = now
    db.query(GpsLocation).filter(
        GpsLocation.surveyor_id == session.surveyor_id,
        GpsLocation.field_session_id == session.id,
    ).update({"is_tracking": False})
    record_audit_log(db, action="field_session.pause", entity_type="field_session", entity_id=str(session.id), user_id=current_user.id)
    db.commit()
    db.refresh(session)
    await tracking_manager.broadcast_to_watchers(
        {"type": "session_paused", "surveyor_id": str(session.surveyor_id), "field_session_id": str(session.id), "paused_at": now.isoformat()}
    )
    return _to_session_read(session)


@router.post("/{session_id}/resume", response_model=FieldSessionRead)
async def resume_field_session(
    session_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.SURVEYOR)),
    db: Session = Depends(get_db),
) -> FieldSessionRead:
    session = _get_owned_session(db, session_id, current_user)
    if session.status != FieldSessionStatus.PAUSED:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Only a paused session can be resumed")

    now = datetime.now(timezone.utc)
    if session.paused_at:
        session.paused_duration_seconds += max(0, int((now - session.paused_at).total_seconds()))
    session.status = FieldSessionStatus.ACTIVE
    session.resumed_at = now
    session.updated_at = now
    record_audit_log(db, action="field_session.resume", entity_type="field_session", entity_id=str(session.id), user_id=current_user.id)
    db.commit()
    db.refresh(session)
    await tracking_manager.broadcast_to_watchers(
        {"type": "session_resumed", "surveyor_id": str(session.surveyor_id), "field_session_id": str(session.id), "resumed_at": now.isoformat()}
    )
    return _to_session_read(session)


@router.post("/{session_id}/end", response_model=FieldSessionRead)
async def end_field_session(
    session_id: uuid.UUID,
    payload: FieldSessionEnd,
    current_user: User = Depends(require_roles(UserRole.SURVEYOR, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> FieldSessionRead:
    session = _get_owned_session(db, session_id, current_user)
    if session.status not in OPEN_SESSION_STATUSES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Field session is already completed")
    if (payload.latitude is None) != (payload.longitude is None):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Both GPS coordinates are required")

    now = datetime.now(timezone.utc)
    was_paused = session.status == FieldSessionStatus.PAUSED
    session.status = FieldSessionStatus.COMPLETED
    session.ended_at = now
    session.updated_at = now
    end_location_reliable = payload.accuracy_meters is None or payload.accuracy_meters <= 100
    session.end_latitude = payload.latitude if end_location_reliable else None
    session.end_longitude = payload.longitude if end_location_reliable else None
    if payload.notes:
        session.notes = payload.notes
    if was_paused and session.paused_at:
        session.paused_duration_seconds += max(0, int((now - session.paused_at).total_seconds()))

    db.query(GpsLocation).filter(
        GpsLocation.surveyor_id == session.surveyor_id,
        GpsLocation.field_session_id == session.id,
    ).update({"is_tracking": False})
    if payload.latitude is not None and payload.longitude is not None and end_location_reliable:
        previous_point = (
            db.query(GpsLocationHistory)
            .filter(GpsLocationHistory.field_session_id == session.id)
            .order_by(GpsLocationHistory.recorded_at.desc(), GpsLocationHistory.id.desc())
            .first()
        )
        segment_distance = 0.0
        if previous_point:
            segment_distance = distance_between_coordinates(
                previous_point.latitude,
                previous_point.longitude,
                payload.latitude,
                payload.longitude,
            )
        if payload.accuracy_meters is None or payload.accuracy_meters <= 100:
            if previous_point is None or segment_distance >= 5:
                db.add(
                    GpsLocationHistory(
                        surveyor_id=session.surveyor_id,
                        field_session_id=session.id,
                        latitude=payload.latitude,
                        longitude=payload.longitude,
                        accuracy_meters=payload.accuracy_meters,
                        recorded_at=now,
                    )
                )
                if previous_point:
                    session.total_distance_meters = (session.total_distance_meters or 0) + segment_distance
            _set_location_row(
                db,
                surveyor_id=session.surveyor_id,
                session_id=session.id,
                latitude=payload.latitude,
                longitude=payload.longitude,
                accuracy_meters=payload.accuracy_meters,
                is_tracking=False,
                recorded_at=now,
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
            "ended_at": now.isoformat(),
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
        .limit(200)
        .all()
    )
    return [_to_session_read(row) for row in rows]
