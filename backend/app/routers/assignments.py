from typing import List, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_current_user, require_roles
from app.db.session import get_db
from app.models.field_live import NotificationType
from app.models.operations import AssignmentStatus, SurveyAssignment, SurveyResponse
from app.models.survey import Survey, SurveyStatus
from app.models.user import User, UserRole
from app.schemas.operations import AssignmentCreate, AssignmentRead, AssignmentUpdate
from app.services.audit_service import record_audit_log
from app.services.email_service import send_assignment_email
from app.services.notification_service import create_notification

router = APIRouter(prefix="/assignments", tags=["Assignments"])


def _to_assignment_read(db: Session, a: SurveyAssignment) -> AssignmentRead:
    collected = (
        db.query(func.count(SurveyResponse.id))
        .filter(SurveyResponse.assignment_id == a.id)
        .scalar()
        or 0
    )
    return AssignmentRead(
        id=a.id,
        survey_id=a.survey_id,
        surveyor_id=a.surveyor_id,
        assigned_by=a.assigned_by,
        priority=a.priority,
        status=a.status,
        due_date=a.due_date,
        target_responses=a.target_responses,
        assigned_area=a.assigned_area,
        instructions=a.instructions,
        notes=a.notes,
        created_at=a.created_at,
        updated_at=a.updated_at,
        survey_title=a.survey.title if a.survey else None,
        survey_slug=a.survey.public_slug if a.survey else None,
        surveyor_name=a.surveyor.profile.full_name if a.surveyor and a.surveyor.profile else None,
        surveyor_email=a.surveyor.email if a.surveyor else None,
        collected_responses=collected,
        remaining_responses=max(a.target_responses - collected, 0),
        target_reached=collected >= a.target_responses,
    )


@router.post("", response_model=AssignmentRead, status_code=status.HTTP_201_CREATED)
async def create_assignment(
    payload: AssignmentCreate,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> AssignmentRead:
    survey = db.query(Survey).filter(Survey.id == payload.survey_id).first()
    if not survey:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Survey not found")
    if survey.status != SurveyStatus.PUBLISHED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only published surveys can be assigned",
        )

    surveyor = db.query(User).filter(User.id == payload.surveyor_id).first()
    if not surveyor or surveyor.role != UserRole.SURVEYOR or not surveyor.is_active or not surveyor.is_approved:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Target user must be an active, approved surveyor",
        )

    assignment = SurveyAssignment(
        survey_id=payload.survey_id,
        surveyor_id=payload.surveyor_id,
        assigned_by=admin_user.id,
        priority=payload.priority,
        due_date=payload.due_date,
        target_responses=payload.target_responses,
        assigned_area=payload.assigned_area.strip() if payload.assigned_area else None,
        instructions=payload.instructions.strip() if payload.instructions else None,
        notes=payload.notes.strip() if payload.notes else None,
    )
    db.add(assignment)
    db.flush()

    record_audit_log(
        db,
        action="assignment.create",
        entity_type="assignment",
        entity_id=str(assignment.id),
        user_id=admin_user.id,
        details={"survey_id": str(payload.survey_id), "surveyor_id": str(payload.surveyor_id)},
    )
    due_text = payload.due_date.astimezone().strftime("%d %b %Y, %I:%M %p") if payload.due_date else None
    message_parts = [f"You have been assigned to '{survey.title}' (priority: {payload.priority.value})."]
    if payload.assigned_area:
        message_parts.append(f"Area: {payload.assigned_area.strip()}.")
    if due_text:
        message_parts.append(f"Deadline: {due_text}.")
    if payload.instructions:
        message_parts.append(f"Instructions: {payload.instructions.strip()}")
    create_notification(
        db,
        user_id=payload.surveyor_id,
        title="New Survey Assignment",
        message=" ".join(message_parts),
        notification_type=NotificationType.ASSIGNMENT,
        link_url="/field",
    )
    db.commit()
    await send_assignment_email(
        surveyor.email,
        survey_title=survey.title,
        assigned_area=payload.assigned_area,
        due_date=due_text,
        instructions=payload.instructions,
    )

    created = (
        db.query(SurveyAssignment)
        .options(
            joinedload(SurveyAssignment.survey),
            joinedload(SurveyAssignment.surveyor).joinedload(User.profile),
        )
        .filter(SurveyAssignment.id == assignment.id)
        .first()
    )
    return _to_assignment_read(db, created)


@router.get("", response_model=List[AssignmentRead])
def list_assignments(
    status_filter: Optional[AssignmentStatus] = Query(default=None, alias="status"),
    surveyor_id: Optional[uuid.UUID] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[AssignmentRead]:
    query = db.query(SurveyAssignment).options(
        joinedload(SurveyAssignment.survey),
        joinedload(SurveyAssignment.surveyor).joinedload(User.profile),
    )

    if current_user.role == UserRole.SURVEYOR:
        query = query.filter(SurveyAssignment.surveyor_id == current_user.id)
    elif surveyor_id is not None:
        query = query.filter(SurveyAssignment.surveyor_id == surveyor_id)

    if status_filter is not None:
        query = query.filter(SurveyAssignment.status == status_filter)

    rows = query.order_by(SurveyAssignment.created_at.desc()).all()
    return [_to_assignment_read(db, r) for r in rows]


@router.patch("/{assignment_id}", response_model=AssignmentRead)
def update_assignment(
    assignment_id: uuid.UUID,
    payload: AssignmentUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AssignmentRead:
    assignment = (
        db.query(SurveyAssignment)
        .options(
            joinedload(SurveyAssignment.survey),
            joinedload(SurveyAssignment.surveyor).joinedload(User.profile),
        )
        .filter(SurveyAssignment.id == assignment_id)
        .first()
    )
    if not assignment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found")

    if current_user.role == UserRole.SURVEYOR:
        if assignment.surveyor_id != current_user.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        if payload.status is None:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Surveyors can only update status")
        assignment.status = payload.status
    elif current_user.role == UserRole.ADMIN:
        updates = payload.model_dump(exclude_unset=True)
        if "surveyor_id" in updates and updates["surveyor_id"]:
            new_surveyor = db.query(User).filter(User.id == updates["surveyor_id"]).first()
            if (
                not new_surveyor
                or new_surveyor.role != UserRole.SURVEYOR
                or not new_surveyor.is_active
                or not new_surveyor.is_approved
            ):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Target user must be an active, approved surveyor",
                )
        for field, value in updates.items():
            if field in {"assigned_area", "instructions", "notes"} and isinstance(value, str):
                value = value.strip() or None
            setattr(assignment, field, value)
    else:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")

    record_audit_log(
        db,
        action="assignment.update",
        entity_type="assignment",
        entity_id=str(assignment.id),
        user_id=current_user.id,
        details={"status": assignment.status.value},
    )
    db.commit()
    db.refresh(assignment)
    return _to_assignment_read(db, assignment)


@router.delete("/{assignment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_assignment(
    assignment_id: uuid.UUID,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> None:
    assignment = db.query(SurveyAssignment).filter(SurveyAssignment.id == assignment_id).first()
    if not assignment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found")
    db.delete(assignment)
    db.commit()
