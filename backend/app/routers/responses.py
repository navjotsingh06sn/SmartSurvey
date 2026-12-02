from typing import List
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.operations import AssignmentStatus, FieldSession, FieldSessionStatus, ResponseAnswer, SurveyAssignment, SurveyResponse
from app.models.survey import Question, Survey, SurveyStatus, SurveyVersion
from app.models.user import User, UserRole
from app.schemas.operations import (
    OfflineSyncBatchRequest,
    OfflineSyncBatchResponse,
    OfflineSyncResultItem,
    PublicSurveyRead,
    ResponseRead,
    ResponseAnswerRead,
    ResponseSubmit,
)
from app.schemas.survey import SurveyVersionRead
from app.services.audit_service import record_audit_log
from app.services.response_service import DuplicateSubmissionError, save_survey_response

router = APIRouter(tags=["Responses"])


def _validate_field_submission(db: Session, payload: ResponseSubmit, user: User) -> None:
    if user.role != UserRole.SURVEYOR:
        return
    if not payload.assignment_id or not payload.field_session_id:
        raise HTTPException(status_code=422, detail="Start the assigned survey before submitting responses")
    if payload.latitude is None or payload.longitude is None:
        raise HTTPException(status_code=422, detail="A current GPS location is required to submit")
    assignment = db.query(SurveyAssignment).filter(
        SurveyAssignment.id == payload.assignment_id,
        SurveyAssignment.surveyor_id == user.id,
        SurveyAssignment.survey_id == payload.survey_id,
        SurveyAssignment.status == AssignmentStatus.IN_PROGRESS,
    ).first()
    session = db.query(FieldSession).filter(
        FieldSession.id == payload.field_session_id,
        FieldSession.surveyor_id == user.id,
        FieldSession.assignment_id == payload.assignment_id,
        FieldSession.status == FieldSessionStatus.ACTIVE,
    ).first()
    if not assignment or not session:
        raise HTTPException(status_code=403, detail="This response must belong to your active assigned survey session")


def _response_read(row: SurveyResponse) -> ResponseRead:
    name = row.submitter.profile.full_name if row.submitter and row.submitter.profile else None
    answers = [ResponseAnswerRead(
        question_id=a.question_id, question_text=a.question.question_text,
        question_order=a.question.order_index, is_skipped=a.is_skipped,
        answer_text=a.answer_text, answer_number=a.answer_number,
        answer_boolean=a.answer_boolean, answer_json=a.answer_json,
    ) for a in sorted(row.answers, key=lambda item: item.question.order_index)]
    return ResponseRead(
        id=row.id, survey_id=row.survey_id, survey_version_id=row.survey_version_id,
        assignment_id=row.assignment_id, field_session_id=row.field_session_id,
        submitted_by_user_id=row.submitted_by_user_id, is_anonymous=row.is_anonymous,
        client_submission_id=row.client_submission_id, latitude=row.latitude, longitude=row.longitude,
        submitted_at=row.submitted_at, synced_at=row.synced_at, surveyor_name=name,
        surveyor_email=row.submitter.email if row.submitter else None, answers=answers,
    )


def _get_published_survey_and_version(db: Session, *, slug: str | None = None, survey_id: uuid.UUID | None = None):
    query = db.query(Survey)
    if slug is not None:
        query = query.filter(Survey.public_slug == slug)
    else:
        query = query.filter(Survey.id == survey_id)

    survey = query.first()
    if not survey:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Survey not found")
    if survey.status != SurveyStatus.PUBLISHED:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Survey is not published")

    version = (
        db.query(SurveyVersion)
        .options(joinedload(SurveyVersion.questions).joinedload(Question.options))
        .filter(
            SurveyVersion.survey_id == survey.id,
            SurveyVersion.version_number == survey.current_version_number,
        )
        .first()
    )
    if not version:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Published survey version not found")
    return survey, version


@router.get("/public/surveys/{slug}", response_model=PublicSurveyRead)
def get_public_survey(slug: str, db: Session = Depends(get_db)) -> PublicSurveyRead:
    survey, version = _get_published_survey_and_version(db, slug=slug)
    return PublicSurveyRead(
        survey_id=survey.id,
        title=survey.title,
        description=survey.description,
        public_slug=survey.public_slug,
        version=SurveyVersionRead.model_validate(version),
    )


@router.post("/public/surveys/{slug}/responses", response_model=ResponseRead, status_code=status.HTTP_201_CREATED)
def submit_public_response(
    slug: str,
    payload: ResponseSubmit,
    db: Session = Depends(get_db),
) -> ResponseRead:
    survey, version = _get_published_survey_and_version(db, slug=slug)
    payload.is_anonymous = True
    try:
        response = save_survey_response(
            db,
            survey=survey,
            version=version,
            payload=payload,
            submitted_by_user_id=None,
        )
    except DuplicateSubmissionError as dup:
        return _response_read(dup.existing_response)

    db.commit()
    db.refresh(response)
    return _response_read(response)


@router.post("/responses", response_model=ResponseRead, status_code=status.HTTP_201_CREATED)
def submit_authenticated_response(
    payload: ResponseSubmit,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ResponseRead:
    if not payload.survey_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="survey_id is required")

    _validate_field_submission(db, payload, current_user)
    survey, version = _get_published_survey_and_version(db, survey_id=payload.survey_id)
    try:
        response = save_survey_response(
            db,
            survey=survey,
            version=version,
            payload=payload,
            submitted_by_user_id=current_user.id,
        )
    except DuplicateSubmissionError as dup:
        return _response_read(dup.existing_response)

    record_audit_log(
        db,
        action="response.submit",
        entity_type="survey_response",
        entity_id=str(response.id),
        user_id=current_user.id,
        details={"survey_id": str(survey.id), "is_anonymous": payload.is_anonymous},
    )
    db.commit()
    db.refresh(response)
    return _response_read(response)


@router.post("/responses/sync", response_model=OfflineSyncBatchResponse)
def sync_offline_responses(
    batch: OfflineSyncBatchRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OfflineSyncBatchResponse:
    results: List[OfflineSyncResultItem] = []

    for item in batch.submissions:
        cid = item.client_submission_id or str(uuid.uuid4())
        item.client_submission_id = cid
        if not item.survey_id:
            results.append(
                OfflineSyncResultItem(
                    client_submission_id=cid,
                    status="error",
                    error="Missing survey_id",
                )
            )
            continue

        try:
            _validate_field_submission(db, item, current_user)
            survey, version = _get_published_survey_and_version(db, survey_id=item.survey_id)
            resp = save_survey_response(
                db,
                survey=survey,
                version=version,
                payload=item,
                submitted_by_user_id=current_user.id,
                is_sync=True,
            )
            db.commit()
            db.refresh(resp)
            results.append(
                OfflineSyncResultItem(
                    client_submission_id=cid,
                    status="synced",
                    response_id=resp.id,
                )
            )
        except DuplicateSubmissionError as dup:
            db.rollback()
            results.append(
                OfflineSyncResultItem(
                    client_submission_id=cid,
                    status="duplicate_skipped",
                    response_id=dup.existing_response.id,
                )
            )
        except HTTPException as exc:
            db.rollback()
            results.append(
                OfflineSyncResultItem(
                    client_submission_id=cid,
                    status="error",
                    error=str(exc.detail),
                )
            )
        except Exception as exc:
            db.rollback()
            results.append(
                OfflineSyncResultItem(
                    client_submission_id=cid,
                    status="error",
                    error=str(exc),
                )
            )

    return OfflineSyncBatchResponse(results=results)


@router.get("/responses/survey/{survey_id}", response_model=List[ResponseRead])
def list_survey_responses(
    survey_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[ResponseRead]:
    query = db.query(SurveyResponse).options(
        joinedload(SurveyResponse.submitter).joinedload(User.profile),
        joinedload(SurveyResponse.answers).joinedload(ResponseAnswer.question),
    ).filter(SurveyResponse.survey_id == survey_id)
    if current_user.role == UserRole.SURVEYOR:
        query = query.filter(SurveyResponse.submitted_by_user_id == current_user.id)
    rows = query.order_by(SurveyResponse.submitted_at.desc()).all()
    return [_response_read(r) for r in rows]
