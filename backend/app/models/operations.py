import enum
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import (
    Boolean,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class AssignmentPriority(str, enum.Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    URGENT = "urgent"


class AssignmentStatus(str, enum.Enum):
    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class FieldSessionStatus(str, enum.Enum):
    ACTIVE = "active"
    PAUSED = "paused"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class SurveyAssignment(Base):
    __tablename__ = "survey_assignments"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    survey_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("surveys.id", ondelete="CASCADE"), nullable=False, index=True
    )
    surveyor_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    assigned_by: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    priority: Mapped[AssignmentPriority] = mapped_column(
        Enum(AssignmentPriority, name="assignment_priority", values_callable=lambda e: [m.value for m in e]),
        default=AssignmentPriority.MEDIUM,
        nullable=False,
    )
    status: Mapped[AssignmentStatus] = mapped_column(
        Enum(AssignmentStatus, name="assignment_status", values_callable=lambda e: [m.value for m in e]),
        default=AssignmentStatus.PENDING,
        nullable=False,
        index=True,
    )
    due_date: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    target_responses: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    assigned_area: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    instructions: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )

    survey = relationship("Survey", foreign_keys=[survey_id])
    surveyor = relationship("User", foreign_keys=[surveyor_id])
    assigner = relationship("User", foreign_keys=[assigned_by])


class FieldSession(Base):
    __tablename__ = "field_sessions"
    __table_args__ = (
        Index(
            "uq_field_sessions_one_open_per_surveyor",
            "surveyor_id",
            unique=True,
            postgresql_where=text("status IN ('active', 'paused')"),
            sqlite_where=text("status IN ('active', 'paused')"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    surveyor_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    survey_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("surveys.id", ondelete="SET NULL"), nullable=True, index=True
    )
    assignment_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("survey_assignments.id", ondelete="SET NULL"), nullable=True, index=True
    )
    status: Mapped[FieldSessionStatus] = mapped_column(
        Enum(FieldSessionStatus, name="field_session_status", values_callable=lambda e: [m.value for m in e]),
        default=FieldSessionStatus.ACTIVE,
        nullable=False,
        index=True,
    )
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    ended_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    paused_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    resumed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    paused_duration_seconds: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_distance_meters: Mapped[float] = mapped_column(Float, default=0, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)
    start_latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    start_longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    end_latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    end_longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    surveyor = relationship("User", foreign_keys=[surveyor_id])
    assignment = relationship("SurveyAssignment", foreign_keys=[assignment_id])
    visits: Mapped[List["FieldVisit"]] = relationship(
        "FieldVisit", back_populates="field_session", cascade="all, delete-orphan"
    )


class FieldVisit(Base):
    __tablename__ = "field_visits"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    field_session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("field_sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    surveyor_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    assignment_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("survey_assignments.id", ondelete="SET NULL"), nullable=True
    )
    latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    accuracy_meters: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    location_label: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    visited_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    field_session: Mapped["FieldSession"] = relationship("FieldSession", back_populates="visits")


class SurveyResponse(Base):
    __tablename__ = "survey_responses"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    survey_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("surveys.id", ondelete="CASCADE"), nullable=False, index=True
    )
    survey_version_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("survey_versions.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    assignment_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("survey_assignments.id", ondelete="SET NULL"), nullable=True, index=True
    )
    field_session_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("field_sessions.id", ondelete="SET NULL"), nullable=True
    )
    field_visit_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("field_visits.id", ondelete="SET NULL"), nullable=True
    )
    submitted_by_user_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    is_anonymous: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    client_submission_id: Mapped[Optional[str]] = mapped_column(
        String(100), unique=True, nullable=True, index=True
    )
    latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    submitted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    synced_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    answers: Mapped[List["ResponseAnswer"]] = relationship(
        "ResponseAnswer", back_populates="response", cascade="all, delete-orphan"
    )
    survey_version = relationship("SurveyVersion", foreign_keys=[survey_version_id])
    submitter = relationship("User", foreign_keys=[submitted_by_user_id])
    assignment: Mapped[Optional["SurveyAssignment"]] = relationship(
        "SurveyAssignment", foreign_keys=[assignment_id]
    )
    field_visit: Mapped[Optional["FieldVisit"]] = relationship(
        "FieldVisit", foreign_keys=[field_visit_id]
    )


class ResponseAnswer(Base):
    __tablename__ = "response_answers"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    response_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("survey_responses.id", ondelete="CASCADE"), nullable=False, index=True
    )
    question_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("questions.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    is_skipped: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    answer_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    answer_number: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    answer_boolean: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    answer_json: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSONB, nullable=True)

    response: Mapped["SurveyResponse"] = relationship("SurveyResponse", back_populates="answers")
    question = relationship("Question", foreign_keys=[question_id])
