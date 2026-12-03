from typing import List
import uuid

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.deps import get_current_user, require_roles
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
from app.services.excel_export_service import build_responses_workbook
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
    saved_answers = {answer.question_id: answer for answer in row.answers}
    question_snapshot = row.survey_version.questions if row.survey_version else [answer.question for answer in row.answers]
    answers = []
    for question in sorted(question_snapshot, key=lambda item: item.order_index):
        saved = saved_answers.get(question.id)
        answers.append(ResponseAnswerRead(
            question_id=question.id,
            question_text=question.question_text,
            question_order=question.order_index,
            is_skipped=saved.is_skipped if saved else False,
            answer_text=saved.answer_text if saved else None,
            answer_number=saved.answer_number if saved else None,
            answer_boolean=saved.answer_boolean if saved else None,
            answer_json=saved.answer_json if saved else None,
        ))
    return ResponseRead(
        id=row.id, survey_id=row.survey_id, survey_version_id=row.survey_version_id,
        assignment_id=row.assignment_id, field_session_id=row.field_session_id,
        submitted_by_user_id=row.submitted_by_user_id, is_anonymous=row.is_anonymous,
        client_submission_id=row.client_submission_id, latitude=row.latitude, longitude=row.longitude,
        location_label=(row.field_visit.location_label if row.field_visit else None)
        or (row.assignment.assigned_area if row.assignment else None),
        assignment_area=row.assignment.assigned_area if row.assignment else None,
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
    payload.assignment_id = None
    payload.field_session_id = None
    payload.location_label = None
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


def _response_query(db: Session):
    return db.query(SurveyResponse).options(
        joinedload(SurveyResponse.submitter).joinedload(User.profile),
        joinedload(SurveyResponse.answers).joinedload(ResponseAnswer.question),
        joinedload(SurveyResponse.assignment),
        joinedload(SurveyResponse.field_visit),
        joinedload(SurveyResponse.survey_version).joinedload(SurveyVersion.questions),
    )


def _saved_answer_value(answer: ResponseAnswer) -> object:
    if answer.is_skipped:
        return "Skipped"
    if answer.answer_text is not None:
        return answer.answer_text
    if answer.answer_number is not None:
        return answer.answer_number
    if answer.answer_boolean is not None:
        return "Yes" if answer.answer_boolean else "No"
    if answer.answer_json is not None:
        return answer.answer_json
    return ""


def _build_workbook_data(db: Session) -> list[dict]:
    surveys = (
        db.query(Survey)
        .options(selectinload(Survey.versions).selectinload(SurveyVersion.questions))
        .order_by(Survey.created_at.asc())
        .all()
    )
    responses = _response_query(db).order_by(SurveyResponse.submitted_at.asc()).all()
    responses_by_survey: dict[uuid.UUID, list[SurveyResponse]] = {}
    for response in responses:
        responses_by_survey.setdefault(response.survey_id, []).append(response)

    result = []
    for survey in surveys:
        questions = []
        seen_question_ids = set()
        for version in sorted(survey.versions, key=lambda item: item.version_number):
            for question in sorted(version.questions, key=lambda item: item.order_index):
                if question.id not in seen_question_ids:
                    seen_question_ids.add(question.id)
                    questions.append({"id": str(question.id), "text": question.question_text})

        rows = []
        for response in responses_by_survey.get(survey.id, []):
            surveyor = (
                response.submitter.profile.full_name
                if response.submitter and response.submitter.profile and response.submitter.profile.full_name
                else response.submitter.email if response.submitter else "Anonymous"
            )
            answer_map = {str(answer.question_id): _saved_answer_value(answer) for answer in response.answers}
            rows.append({
                "survey_id": str(response.survey_id),
                "response_id": str(response.id),
                "submitted_at": response.submitted_at.isoformat(sep=" ", timespec="seconds"),
                "surveyor": surveyor,
                "location_name": (response.field_visit.location_label if response.field_visit else None)
                or (response.assignment.assigned_area if response.assignment else ""),
                "assignment_id": str(response.assignment_id) if response.assignment_id else "",
                "survey_version": f"v{response.survey_version.version_number}" if response.survey_version else "",
                "answers": answer_map,
            })
        result.append({
            "survey_id": str(survey.id),
            "title": survey.title,
            "questions": questions,
            "responses": rows,
        })
    return result


@router.get("/responses/summary")
def response_counts_by_survey(
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> list[dict]:
    counts = dict(
        db.query(SurveyResponse.survey_id, func.count(SurveyResponse.id))
        .group_by(SurveyResponse.survey_id)
        .all()
    )
    return [
        {"survey_id": str(survey_id), "response_count": count}
        for survey_id, count in counts.items()
    ]


@router.get("/responses/workbook")
def view_response_workbook(
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> dict:
    base_columns = [
        {"key": "survey_id", "label": "Survey ID"},
        {"key": "response_id", "label": "Response ID"},
        {"key": "submitted_at", "label": "Submitted At"},
        {"key": "surveyor", "label": "Surveyor"},
        {"key": "location_name", "label": "Location Name"},
        {"key": "assignment_id", "label": "Assignment ID"},
        {"key": "survey_version", "label": "Survey Version"},
    ]
    sheets = []
    for survey in _build_workbook_data(db):
        question_columns = [
            {
                "key": f"question:{question['id']}",
                "label": f"{question['text']} (QID {question['id'][:8]})",
                "question_id": question["id"],
            }
            for question in survey["questions"]
        ]
        sheets.append({
            "survey_id": survey["survey_id"],
            "title": survey["title"],
            "response_count": len(survey["responses"]),
            "columns": base_columns + question_columns,
            "rows": [
                {
                    **{key: row.get(key, "") for key in (
                        "survey_id", "response_id", "submitted_at", "surveyor", "location_name", "assignment_id", "survey_version"
                    )},
                    **{f"question:{question_id}": value for question_id, value in row["answers"].items()},
                }
                for row in survey["responses"]
            ],
        })
    return {"sheets": sheets}


@router.get("/responses/assignment/{assignment_id}", response_model=List[ResponseRead])
def list_assignment_responses(
    assignment_id: uuid.UUID,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> List[ResponseRead]:
    assignment = db.query(SurveyAssignment).filter(SurveyAssignment.id == assignment_id).first()
    if not assignment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found")
    rows = (
        _response_query(db)
        .filter(SurveyResponse.assignment_id == assignment_id)
        .order_by(SurveyResponse.submitted_at.desc())
        .all()
    )
    return [_response_read(row) for row in rows]


@router.get("/responses/survey/{survey_id}", response_model=List[ResponseRead])
def list_survey_responses(
    survey_id: uuid.UUID,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> List[ResponseRead]:
    survey_exists = db.query(Survey.id).filter(Survey.id == survey_id).first()
    if not survey_exists:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Survey not found")
    rows = (
        _response_query(db)
        .filter(SurveyResponse.survey_id == survey_id)
        .order_by(SurveyResponse.submitted_at.desc())
        .all()
    )
    return [_response_read(r) for r in rows]


@router.get("/responses/export.xlsx")
def export_all_survey_responses(
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> Response:
    sheet_data = _build_workbook_data(db)
    workbook_bytes = build_responses_workbook(sheet_data)
    file_name = "smart-survey-responses.xlsx"
    record_audit_log(
        db,
        action="report.generate_xlsx",
        entity_type="survey_response",
        user_id=admin_user.id,
        details={"survey_count": len(sheet_data), "response_count": sum(len(survey["responses"]) for survey in sheet_data)},
    )
    db.commit()
    return Response(
        content=workbook_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{file_name}"'},
    )
