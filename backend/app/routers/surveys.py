from datetime import datetime, timezone
import re
import secrets
from typing import List, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_current_user, require_roles
from app.db.session import get_db
from app.models.operations import AssignmentStatus, SurveyAssignment
from app.models.survey import Question, QuestionOption, Survey, SurveyStatus, SurveyVersion
from app.models.user import User, UserRole
from app.schemas.survey import (
    SurveyCreate,
    SurveyDetailRead,
    SurveyListItem,
    SurveyUpdate,
    SurveyVersionCreateRequest,
    SurveyVersionRead,
    SurveyVersionSaveQuestionsRequest,
)
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/surveys", tags=["Surveys"])


def _slugify(title: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:50] or "survey"
    return f"{base}-{secrets.token_hex(4)}"


@router.post("", response_model=SurveyDetailRead, status_code=status.HTTP_201_CREATED)
def create_survey(
    payload: SurveyCreate,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> SurveyDetailRead:
    survey = Survey(
        title=payload.title.strip(),
        description=payload.description.strip() if payload.description else None,
        status=SurveyStatus.DRAFT,
        public_slug=_slugify(payload.title),
        current_version_number=1,
        created_by=admin_user.id,
    )
    db.add(survey)
    db.flush()

    version = SurveyVersion(
        survey_id=survey.id,
        version_number=1,
        title=survey.title,
        description=survey.description,
        is_published=False,
        created_by=admin_user.id,
    )
    db.add(version)
    db.flush()

    for idx, q in enumerate(payload.questions):
        question = Question(
            survey_version_id=version.id,
            question_text=q.question_text.strip(),
            question_type=q.question_type,
            is_required=q.is_required,
            order_index=q.order_index if q.order_index else idx,
            settings_json=q.settings_json,
        )
        db.add(question)
        db.flush()

        for opt_idx, opt in enumerate(q.options):
            db.add(
                QuestionOption(
                    question_id=question.id,
                    option_text=opt.option_text.strip(),
                    option_value=(opt.option_value or opt.option_text).strip(),
                    order_index=opt.order_index if opt.order_index else opt_idx,
                )
            )

    record_audit_log(
        db,
        action="survey.create",
        entity_type="survey",
        entity_id=str(survey.id),
        user_id=admin_user.id,
        details={"title": survey.title, "question_count": len(payload.questions)},
    )
    db.commit()

    created = (
        db.query(Survey)
        .options(
            joinedload(Survey.versions)
            .joinedload(SurveyVersion.questions)
            .joinedload(Question.options)
        )
        .filter(Survey.id == survey.id)
        .first()
    )
    return SurveyDetailRead.model_validate(created)


@router.get("", response_model=List[SurveyListItem])
def list_surveys(
    status_filter: Optional[SurveyStatus] = Query(default=None, alias="status"),
    search: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[SurveyListItem]:
    query = db.query(Survey)
    if current_user.role == UserRole.SURVEYOR:
        query = (
            query.join(SurveyAssignment, SurveyAssignment.survey_id == Survey.id)
            .filter(
                SurveyAssignment.surveyor_id == current_user.id,
                SurveyAssignment.status.in_([AssignmentStatus.PENDING, AssignmentStatus.IN_PROGRESS]),
                Survey.status == SurveyStatus.PUBLISHED,
            )
            .distinct()
        )
    elif current_user.role != UserRole.ADMIN:
        query = query.filter(Survey.status == SurveyStatus.PUBLISHED)
    elif status_filter is not None:
        query = query.filter(Survey.status == status_filter)

    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter(Survey.title.ilike(pattern))

    surveys = query.order_by(Survey.updated_at.desc()).all()
    return [SurveyListItem.model_validate(s) for s in surveys]


@router.get("/{survey_id}", response_model=SurveyDetailRead)
def get_survey(
    survey_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SurveyDetailRead:
    survey = (
        db.query(Survey)
        .options(
            joinedload(Survey.versions)
            .joinedload(SurveyVersion.questions)
            .joinedload(Question.options)
        )
        .filter(Survey.id == survey_id)
        .first()
    )
    if not survey:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Survey not found")
    if current_user.role == UserRole.SURVEYOR:
        assignment = (
            db.query(SurveyAssignment.id)
            .filter(
                SurveyAssignment.survey_id == survey_id,
                SurveyAssignment.surveyor_id == current_user.id,
                SurveyAssignment.status.in_([AssignmentStatus.PENDING, AssignmentStatus.IN_PROGRESS]),
            )
            .first()
        )
        if not assignment:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Survey is not assigned to you")
    if current_user.role != UserRole.ADMIN and survey.status != SurveyStatus.PUBLISHED:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
    return SurveyDetailRead.model_validate(survey)


@router.patch("/{survey_id}", response_model=SurveyListItem)
def update_survey(
    survey_id: uuid.UUID,
    payload: SurveyUpdate,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> SurveyListItem:
    survey = db.query(Survey).filter(Survey.id == survey_id).first()
    if not survey:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Survey not found")

    updates = payload.model_dump(exclude_unset=True)
    if "title" in updates and updates["title"]:
        survey.title = updates["title"].strip()
    if "description" in updates:
        survey.description = updates["description"].strip() if updates["description"] else None
    if "status" in updates and updates["status"] is not None:
        survey.status = updates["status"]
        if updates["status"] == SurveyStatus.PUBLISHED:
            current_ver = (
                db.query(SurveyVersion)
                .filter(
                    SurveyVersion.survey_id == survey.id,
                    SurveyVersion.version_number == survey.current_version_number,
                )
                .first()
            )
            if current_ver and not current_ver.is_published:
                current_ver.is_published = True
                current_ver.published_at = datetime.now(timezone.utc)

    record_audit_log(
        db,
        action="survey.update",
        entity_type="survey",
        entity_id=str(survey.id),
        user_id=admin_user.id,
        details={k: str(v) for k, v in updates.items()},
    )
    db.commit()
    db.refresh(survey)
    return SurveyListItem.model_validate(survey)


@router.delete("/{survey_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_survey(
    survey_id: uuid.UUID,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> None:
    survey = db.query(Survey).filter(Survey.id == survey_id).first()
    if not survey:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Survey not found")

    record_audit_log(
        db,
        action="survey.delete",
        entity_type="survey",
        entity_id=str(survey.id),
        user_id=admin_user.id,
        details={"title": survey.title},
    )
    db.delete(survey)
    db.commit()


def _insert_questions_for_version(db: Session, version_id: uuid.UUID, questions_data) -> None:
    for idx, q in enumerate(questions_data):
        question = Question(
            survey_version_id=version_id,
            question_text=q.question_text.strip(),
            question_type=q.question_type,
            is_required=q.is_required,
            order_index=idx,
            settings_json=q.settings_json,
        )
        db.add(question)
        db.flush()
        for opt_idx, opt in enumerate(q.options):
            db.add(
                QuestionOption(
                    question_id=question.id,
                    option_text=opt.option_text.strip(),
                    option_value=(opt.option_value or opt.option_text).strip(),
                    order_index=opt_idx,
                )
            )


@router.put("/{survey_id}/versions/{version_number}/questions", response_model=SurveyVersionRead)
def save_version_questions(
    survey_id: uuid.UUID,
    version_number: int,
    payload: SurveyVersionSaveQuestionsRequest,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> SurveyVersionRead:
    survey = db.query(Survey).filter(Survey.id == survey_id).first()
    if not survey:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Survey not found")

    version = (
        db.query(SurveyVersion)
        .filter(
            SurveyVersion.survey_id == survey_id,
            SurveyVersion.version_number == version_number,
        )
        .first()
    )
    if not version:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Survey version not found")
    if version.is_published:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Published versions are immutable. Create a new draft version to edit questions.",
        )

    if payload.title:
        version.title = payload.title.strip()
        if version.version_number == survey.current_version_number:
            survey.title = version.title
    if payload.description is not None:
        version.description = payload.description.strip() if payload.description else None
        if version.version_number == survey.current_version_number:
            survey.description = version.description

    existing_questions = db.query(Question).filter(Question.survey_version_id == version.id).all()
    for eq in existing_questions:
        db.delete(eq)
    db.flush()

    _insert_questions_for_version(db, version.id, payload.questions)

    record_audit_log(
        db,
        action="survey.save_builder",
        entity_type="survey_version",
        entity_id=str(version.id),
        user_id=admin_user.id,
        details={"survey_id": str(survey_id), "version": version_number, "questions": len(payload.questions)},
    )
    db.commit()

    refreshed = (
        db.query(SurveyVersion)
        .options(joinedload(SurveyVersion.questions).joinedload(Question.options))
        .filter(SurveyVersion.id == version.id)
        .first()
    )
    return SurveyVersionRead.model_validate(refreshed)


@router.post("/{survey_id}/versions", response_model=SurveyVersionRead, status_code=status.HTTP_201_CREATED)
def create_new_version(
    survey_id: uuid.UUID,
    payload: SurveyVersionCreateRequest,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> SurveyVersionRead:
    survey = (
        db.query(Survey)
        .options(
            joinedload(Survey.versions)
            .joinedload(SurveyVersion.questions)
            .joinedload(Question.options)
        )
        .filter(Survey.id == survey_id)
        .first()
    )
    if not survey:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Survey not found")

    next_num = max((v.version_number for v in survey.versions), default=0) + 1
    source_version = None
    if payload.copy_from_version is not None:
        source_version = next((v for v in survey.versions if v.version_number == payload.copy_from_version), None)
    elif survey.versions:
        source_version = survey.versions[0]

    new_version = SurveyVersion(
        survey_id=survey.id,
        version_number=next_num,
        title=(payload.title or (source_version.title if source_version else survey.title)).strip(),
        description=payload.description if payload.description is not None else (source_version.description if source_version else survey.description),
        is_published=False,
        created_by=admin_user.id,
    )
    db.add(new_version)
    db.flush()

    if source_version:
        for q in sorted(source_version.questions, key=lambda x: x.order_index):
            cloned_q = Question(
                survey_version_id=new_version.id,
                question_text=q.question_text,
                question_type=q.question_type,
                is_required=q.is_required,
                order_index=q.order_index,
                settings_json=q.settings_json,
            )
            db.add(cloned_q)
            db.flush()
            for opt in sorted(q.options, key=lambda o: o.order_index):
                db.add(
                    QuestionOption(
                        question_id=cloned_q.id,
                        option_text=opt.option_text,
                        option_value=opt.option_value,
                        order_index=opt.order_index,
                    )
                )

    record_audit_log(
        db,
        action="survey.create_version",
        entity_type="survey_version",
        entity_id=str(new_version.id),
        user_id=admin_user.id,
        details={"survey_id": str(survey_id), "version_number": next_num},
    )
    db.commit()

    refreshed = (
        db.query(SurveyVersion)
        .options(joinedload(SurveyVersion.questions).joinedload(Question.options))
        .filter(SurveyVersion.id == new_version.id)
        .first()
    )
    return SurveyVersionRead.model_validate(refreshed)


@router.post("/{survey_id}/versions/{version_number}/publish", response_model=SurveyListItem)
def publish_survey_version(
    survey_id: uuid.UUID,
    version_number: int,
    admin_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> SurveyListItem:
    survey = db.query(Survey).filter(Survey.id == survey_id).first()
    if not survey:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Survey not found")

    version = (
        db.query(SurveyVersion)
        .filter(
            SurveyVersion.survey_id == survey_id,
            SurveyVersion.version_number == version_number,
        )
        .first()
    )
    if not version:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Survey version not found")

    version.is_published = True
    version.published_at = datetime.now(timezone.utc)
    survey.current_version_number = version.version_number
    survey.title = version.title
    survey.description = version.description
    survey.status = SurveyStatus.PUBLISHED

    record_audit_log(
        db,
        action="survey.publish_version",
        entity_type="survey",
        entity_id=str(survey.id),
        user_id=admin_user.id,
        details={"version_number": version_number},
    )
    db.commit()
    db.refresh(survey)
    return SurveyListItem.model_validate(survey)
