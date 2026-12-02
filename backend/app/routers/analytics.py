from collections import Counter
from typing import Any, Dict, List
import uuid

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import Date, cast, func
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.field_live import CollaboratorPermission, PdfReport, Team, TeamMember
from app.models.operations import (
    AssignmentStatus,
    FieldSession,
    FieldVisit,
    ResponseAnswer,
    SurveyAssignment,
    SurveyResponse,
)
from app.models.survey import Question, Survey, SurveyVersion
from app.models.user import User, UserRole
from app.services.audit_service import record_audit_log
from app.services.pdf_service import generate_survey_pdf_bytes

router = APIRouter(prefix="/analytics", tags=["Analytics & Reports"])


def _require_analytics_access(db: Session, user: User, permission_key: str = "view_analytics") -> None:
    if user.role == UserRole.ADMIN:
        return
    if user.role == UserRole.COLLABORATOR:
        perm = (
            db.query(CollaboratorPermission)
            .filter(
                CollaboratorPermission.user_id == user.id,
                CollaboratorPermission.permission_key.in_([permission_key, "view_analytics"]),
            )
            .first()
        )
        if perm:
            return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Analytics permission required",
    )


@router.get("/overview")
def get_analytics_overview(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    _require_analytics_access(db, current_user)

    total_responses = db.query(func.count(SurveyResponse.id)).scalar() or 0
    gps_tagged_responses = (
        db.query(func.count(SurveyResponse.id))
        .filter(SurveyResponse.latitude.isnot(None), SurveyResponse.longitude.isnot(None))
        .scalar()
        or 0
    )
    field_visits_count = db.query(func.count(FieldVisit.id)).scalar() or 0

    total_assignments = db.query(func.count(SurveyAssignment.id)).scalar() or 0
    completed_assignments = (
        db.query(func.count(SurveyAssignment.id))
        .filter(SurveyAssignment.status == AssignmentStatus.COMPLETED)
        .scalar()
        or 0
    )
    completion_rate_pct = (
        round((completed_assignments / total_assignments) * 100.0, 1) if total_assignments else 0.0
    )

    # Date-wise analytics
    date_rows = (
        db.query(
            cast(SurveyResponse.submitted_at, Date).label("day"),
            func.count(SurveyResponse.id).label("cnt"),
        )
        .group_by("day")
        .order_by("day")
        .limit(30)
        .all()
    )
    date_wise_responses = [{"date": str(r.day), "count": r.cnt} for r in date_rows]

    # Survey-wise stats
    surveys = db.query(Survey).order_by(Survey.created_at.desc()).all()
    survey_wise_stats = []
    for s in surveys:
        s_resp = db.query(func.count(SurveyResponse.id)).filter(SurveyResponse.survey_id == s.id).scalar() or 0
        s_assign_total = (
            db.query(func.count(SurveyAssignment.id)).filter(SurveyAssignment.survey_id == s.id).scalar() or 0
        )
        s_assign_done = (
            db.query(func.count(SurveyAssignment.id))
            .filter(SurveyAssignment.survey_id == s.id, SurveyAssignment.status == AssignmentStatus.COMPLETED)
            .scalar()
            or 0
        )
        survey_wise_stats.append(
            {
                "survey_id": str(s.id),
                "title": s.title,
                "status": s.status.value,
                "total_responses": s_resp,
                "completion_rate_pct": round((s_assign_done / s_assign_total) * 100.0, 1) if s_assign_total else 0.0,
            }
        )

    # Surveyor performance
    surveyors = (
        db.query(User)
        .options(joinedload(User.profile))
        .filter(User.role == UserRole.SURVEYOR)
        .all()
    )
    surveyor_performance = []
    for u in surveyors:
        resp_cnt = (
            db.query(func.count(SurveyResponse.id))
            .filter(SurveyResponse.submitted_by_user_id == u.id)
            .scalar()
            or 0
        )
        a_total = (
            db.query(func.count(SurveyAssignment.id))
            .filter(SurveyAssignment.surveyor_id == u.id)
            .scalar()
            or 0
        )
        a_done = (
            db.query(func.count(SurveyAssignment.id))
            .filter(SurveyAssignment.surveyor_id == u.id, SurveyAssignment.status == AssignmentStatus.COMPLETED)
            .scalar()
            or 0
        )
        sess_cnt = (
            db.query(func.count(FieldSession.id)).filter(FieldSession.surveyor_id == u.id).scalar() or 0
        )
        surveyor_performance.append(
            {
                "surveyor_id": str(u.id),
                "name": u.profile.full_name if u.profile else u.email,
                "email": u.email,
                "responses_collected": resp_cnt,
                "completed_assignments": a_done,
                "total_assignments": a_total,
                "field_sessions": sess_cnt,
            }
        )

    # Team performance
    teams = db.query(Team).options(joinedload(Team.members)).all()
    team_performance = []
    for t in teams:
        member_ids = [m.user_id for m in t.members]
        team_resp = (
            db.query(func.count(SurveyResponse.id))
            .filter(SurveyResponse.submitted_by_user_id.in_(member_ids))
            .scalar()
            or 0
            if member_ids
            else 0
        )
        team_performance.append(
            {
                "team_id": str(t.id),
                "team_name": t.name,
                "member_count": len(member_ids),
                "responses_collected": team_resp,
            }
        )

    return {
        "total_responses": total_responses,
        "gps_tagged_responses": gps_tagged_responses,
        "field_visits_count": field_visits_count,
        "total_assignments": total_assignments,
        "completed_assignments": completed_assignments,
        "completion_rate_pct": completion_rate_pct,
        "date_wise_responses": date_wise_responses,
        "survey_wise_stats": survey_wise_stats,
        "surveyor_performance": surveyor_performance,
        "team_performance": team_performance,
    }


def _compute_survey_breakdown(db: Session, survey: Survey) -> Dict[str, Any]:
    total_responses = (
        db.query(func.count(SurveyResponse.id)).filter(SurveyResponse.survey_id == survey.id).scalar() or 0
    )
    gps_responses = (
        db.query(func.count(SurveyResponse.id))
        .filter(
            SurveyResponse.survey_id == survey.id,
            SurveyResponse.latitude.isnot(None),
            SurveyResponse.longitude.isnot(None),
        )
        .scalar()
        or 0
    )
    a_total = (
        db.query(func.count(SurveyAssignment.id)).filter(SurveyAssignment.survey_id == survey.id).scalar() or 0
    )
    a_done = (
        db.query(func.count(SurveyAssignment.id))
        .filter(SurveyAssignment.survey_id == survey.id, SurveyAssignment.status == AssignmentStatus.COMPLETED)
        .scalar()
        or 0
    )
    completion_rate = round((a_done / a_total) * 100.0, 1) if a_total else 0.0

    version = (
        db.query(SurveyVersion)
        .options(joinedload(SurveyVersion.questions))
        .filter(
            SurveyVersion.survey_id == survey.id,
            SurveyVersion.version_number == survey.current_version_number,
        )
        .first()
    )

    question_summaries: List[Dict[str, Any]] = []
    if version:
        for q in sorted(version.questions, key=lambda x: x.order_index):
            answers = (
                db.query(ResponseAnswer)
                .join(SurveyResponse, ResponseAnswer.response_id == SurveyResponse.id)
                .filter(ResponseAnswer.question_id == q.id, SurveyResponse.survey_id == survey.id)
                .all()
            )
            vals = []
            nums = []
            for a in answers:
                if a.answer_number is not None:
                    nums.append(a.answer_number)
                    vals.append(str(a.answer_number))
                elif a.answer_boolean is not None:
                    vals.append("Yes" if a.answer_boolean else "No")
                elif a.answer_text:
                    vals.append(a.answer_text)

            if nums:
                summary = f"Avg: {sum(nums) / len(nums):.2f} (n={len(nums)})"
            elif vals:
                top_val, top_cnt = Counter(vals).most_common(1)[0]
                summary = f"Top: '{top_val}' ({top_cnt}x)"
            else:
                summary = "No answers yet"

            question_summaries.append(
                {
                    "question_id": str(q.id),
                    "question_text": q.question_text,
                    "question_type": q.question_type.value,
                    "answer_count": len(answers),
                    "summary": summary,
                }
            )

    date_rows = (
        db.query(
            cast(SurveyResponse.submitted_at, Date).label("day"),
            func.count(SurveyResponse.id).label("cnt"),
        )
        .filter(SurveyResponse.survey_id == survey.id)
        .group_by("day")
        .order_by("day")
        .all()
    )
    date_series = [{"date": str(r.day), "count": r.cnt} for r in date_rows]

    return {
        "survey_id": str(survey.id),
        "title": survey.title,
        "description": survey.description,
        "status": survey.status.value,
        "total_responses": total_responses,
        "gps_responses": gps_responses,
        "completion_rate_pct": completion_rate,
        "question_summaries": question_summaries,
        "date_series": date_series,
    }


@router.get("/surveys/{survey_id}")
def get_survey_analytics(
    survey_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    _require_analytics_access(db, current_user)
    survey = db.query(Survey).filter(Survey.id == survey_id).first()
    if not survey:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Survey not found")
    return _compute_survey_breakdown(db, survey)


@router.get("/surveys/{survey_id}/pdf")
def download_survey_pdf_report(
    survey_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    _require_analytics_access(db, current_user, permission_key="export_reports")
    survey = db.query(Survey).filter(Survey.id == survey_id).first()
    if not survey:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Survey not found")

    data = _compute_survey_breakdown(db, survey)
    pdf_bytes = generate_survey_pdf_bytes(
        survey_title=data["title"],
        survey_description=data["description"],
        survey_status=data["status"],
        total_responses=data["total_responses"],
        gps_responses=data["gps_responses"],
        completion_rate=data["completion_rate_pct"],
        question_summaries=data["question_summaries"],
        date_series=data["date_series"],
    )

    file_name = f"survey-report-{survey.public_slug}.pdf"
    db.add(
        PdfReport(
            survey_id=survey.id,
            generated_by=current_user.id,
            title=f"Report: {survey.title}",
            file_name=file_name,
        )
    )
    record_audit_log(
        db,
        action="report.generate_pdf",
        entity_type="survey",
        entity_id=str(survey.id),
        user_id=current_user.id,
        details={"file_name": file_name},
    )
    db.commit()

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{file_name}"'},
    )


@router.get("/reports")
def list_generated_reports(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_analytics_access(db, current_user, permission_key="export_reports")
    rows = db.query(PdfReport).order_by(PdfReport.created_at.desc()).limit(30).all()
    return [
        {
            "id": str(r.id),
            "survey_id": str(r.survey_id) if r.survey_id else None,
            "title": r.title,
            "file_name": r.file_name,
            "created_at": r.created_at,
        }
        for r in rows
    ]
