from datetime import datetime, timezone
from typing import Optional
import uuid

from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.models.operations import (
    AssignmentStatus,
    FieldVisit,
    ResponseAnswer,
    SurveyAssignment,
    SurveyResponse,
)
from app.models.survey import Survey, SurveyStatus, SurveyVersion
from app.schemas.operations import ResponseSubmit


class DuplicateSubmissionError(Exception):
    def __init__(self, existing_response: SurveyResponse):
        self.existing_response = existing_response


def _has_answer_value(ans) -> bool:
    if ans.answer_text is not None and ans.answer_text.strip() != "":
        return True
    if ans.answer_number is not None:
        return True
    if ans.answer_boolean is not None:
        return True
    if ans.answer_json is not None and len(ans.answer_json) > 0:
        return True
    return False


def save_survey_response(
    db: Session,
    *,
    survey: Survey,
    version: SurveyVersion,
    payload: ResponseSubmit,
    submitted_by_user_id: Optional[uuid.UUID] = None,
    is_sync: bool = False,
) -> SurveyResponse:
    if survey.status != SurveyStatus.PUBLISHED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Survey is not currently accepting responses",
        )

    assignment = None
    if payload.assignment_id:
        assignment = db.query(SurveyAssignment).filter(SurveyAssignment.id == payload.assignment_id).first()
        if not assignment or assignment.survey_id != survey.id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Assignment does not belong to this survey",
            )
        if submitted_by_user_id and assignment.surveyor_id != submitted_by_user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This assignment belongs to another surveyor",
            )

    if payload.client_submission_id:
        existing = (
            db.query(SurveyResponse)
            .filter(SurveyResponse.client_submission_id == payload.client_submission_id)
            .first()
        )
        if existing:
            raise DuplicateSubmissionError(existing)

    answers_by_q = {a.question_id: a for a in payload.answers}
    valid_q_ids = {q.id for q in version.questions}

    for q in version.questions:
        if q.is_required:
            ans = answers_by_q.get(q.id)
            if not ans or (not ans.is_skipped and not _has_answer_value(ans)):
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Required question missing answer: '{q.question_text}'",
                )

    field_visit_id = None
    if payload.field_session_id and submitted_by_user_id and payload.latitude is not None and payload.longitude is not None:
        visit = FieldVisit(
            field_session_id=payload.field_session_id,
            surveyor_id=submitted_by_user_id,
            assignment_id=payload.assignment_id,
            latitude=payload.latitude,
            longitude=payload.longitude,
            accuracy_meters=payload.accuracy_meters,
            location_label=payload.location_label,
        )
        db.add(visit)
        db.flush()
        field_visit_id = visit.id

    now = datetime.now(timezone.utc)
    response = SurveyResponse(
        survey_id=survey.id,
        survey_version_id=version.id,
        assignment_id=payload.assignment_id,
        field_session_id=payload.field_session_id,
        field_visit_id=field_visit_id,
        submitted_by_user_id=None if payload.is_anonymous and not submitted_by_user_id else submitted_by_user_id,
        is_anonymous=payload.is_anonymous,
        client_submission_id=payload.client_submission_id,
        latitude=payload.latitude,
        longitude=payload.longitude,
        submitted_at=payload.submitted_at or now,
        synced_at=now if is_sync else None,
    )
    db.add(response)
    db.flush()

    for ans in payload.answers:
        if ans.question_id not in valid_q_ids:
            continue
        db.add(
            ResponseAnswer(
                response_id=response.id,
                question_id=ans.question_id,
                is_skipped=ans.is_skipped,
                answer_text=ans.answer_text,
                answer_number=ans.answer_number,
                answer_boolean=ans.answer_boolean,
                answer_json=ans.answer_json,
            )
        )

    if assignment and assignment.status == AssignmentStatus.PENDING:
        assignment.status = AssignmentStatus.IN_PROGRESS

    return response
