from datetime import datetime
from typing import Any, Dict, List, Optional
import uuid

from pydantic import BaseModel, ConfigDict, Field

from app.models.operations import AssignmentPriority, AssignmentStatus, FieldSessionStatus
from app.schemas.survey import SurveyVersionRead


class AssignmentCreate(BaseModel):
    survey_id: uuid.UUID
    surveyor_id: uuid.UUID
    priority: AssignmentPriority = AssignmentPriority.MEDIUM
    due_date: Optional[datetime] = None
    target_responses: int = Field(default=1, ge=1, le=10000)
    assigned_area: Optional[str] = Field(default=None, max_length=255)
    instructions: Optional[str] = Field(default=None, max_length=3000)
    notes: Optional[str] = Field(default=None, max_length=1000)


class AssignmentUpdate(BaseModel):
    surveyor_id: Optional[uuid.UUID] = None
    priority: Optional[AssignmentPriority] = None
    status: Optional[AssignmentStatus] = None
    due_date: Optional[datetime] = None
    target_responses: Optional[int] = Field(default=None, ge=1, le=10000)
    assigned_area: Optional[str] = Field(default=None, max_length=255)
    instructions: Optional[str] = Field(default=None, max_length=3000)
    notes: Optional[str] = Field(default=None, max_length=1000)


class AssignmentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    survey_id: uuid.UUID
    surveyor_id: uuid.UUID
    assigned_by: uuid.UUID
    priority: AssignmentPriority
    status: AssignmentStatus
    due_date: Optional[datetime] = None
    target_responses: int
    assigned_area: Optional[str] = None
    instructions: Optional[str] = None
    notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    survey_title: Optional[str] = None
    survey_slug: Optional[str] = None
    surveyor_name: Optional[str] = None
    surveyor_email: Optional[str] = None
    collected_responses: int = 0
    remaining_responses: int = 0
    target_reached: bool = False


class FieldSessionStart(BaseModel):
    assignment_id: uuid.UUID
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    accuracy_meters: Optional[float] = Field(default=None, ge=0, le=100)
    notes: Optional[str] = Field(default=None, max_length=1000)


class FieldSessionEnd(BaseModel):
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    accuracy_meters: Optional[float] = Field(default=None, ge=0)
    notes: Optional[str] = Field(default=None, max_length=1000)


class FieldSessionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    surveyor_id: uuid.UUID
    survey_id: Optional[uuid.UUID] = None
    assignment_id: Optional[uuid.UUID] = None
    status: FieldSessionStatus
    started_at: datetime
    ended_at: Optional[datetime] = None
    paused_at: Optional[datetime] = None
    resumed_at: Optional[datetime] = None
    start_latitude: Optional[float] = None
    start_longitude: Optional[float] = None
    end_latitude: Optional[float] = None
    end_longitude: Optional[float] = None
    total_distance_meters: float = 0
    duration_seconds: int = 0
    updated_at: Optional[datetime] = None
    notes: Optional[str] = None
    surveyor_name: Optional[str] = None
    assignment_title: Optional[str] = None
    assigned_area: Optional[str] = None


class AnswerSubmit(BaseModel):
    question_id: uuid.UUID
    is_skipped: bool = False
    answer_text: Optional[str] = None
    answer_number: Optional[float] = None
    answer_boolean: Optional[bool] = None
    answer_json: Optional[Dict[str, Any]] = None


class ResponseSubmit(BaseModel):
    survey_id: Optional[uuid.UUID] = None
    survey_version_id: Optional[uuid.UUID] = None
    assignment_id: Optional[uuid.UUID] = None
    field_session_id: Optional[uuid.UUID] = None
    is_anonymous: bool = True
    client_submission_id: Optional[str] = Field(default=None, max_length=100)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    accuracy_meters: Optional[float] = Field(default=None, ge=0)
    location_label: Optional[str] = Field(default=None, max_length=255)
    submitted_at: Optional[datetime] = None
    answers: List[AnswerSubmit] = Field(default_factory=list)


class ResponseAnswerRead(BaseModel):
    question_id: uuid.UUID
    question_text: str
    question_order: int
    is_skipped: bool
    answer_text: Optional[str] = None
    answer_number: Optional[float] = None
    answer_boolean: Optional[bool] = None
    answer_json: Optional[Dict[str, Any]] = None


class ResponseRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    survey_id: uuid.UUID
    survey_version_id: uuid.UUID
    assignment_id: Optional[uuid.UUID] = None
    field_session_id: Optional[uuid.UUID] = None
    submitted_by_user_id: Optional[uuid.UUID] = None
    is_anonymous: bool
    client_submission_id: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    location_label: Optional[str] = None
    assignment_area: Optional[str] = None
    submitted_at: datetime
    synced_at: Optional[datetime] = None
    surveyor_name: Optional[str] = None
    surveyor_email: Optional[str] = None
    answers: List[ResponseAnswerRead] = Field(default_factory=list)


class OfflineSyncBatchRequest(BaseModel):
    submissions: List[ResponseSubmit] = Field(default_factory=list)


class OfflineSyncResultItem(BaseModel):
    client_submission_id: str
    status: str  # "synced", "duplicate_skipped", "error"
    response_id: Optional[uuid.UUID] = None
    error: Optional[str] = None


class OfflineSyncBatchResponse(BaseModel):
    results: List[OfflineSyncResultItem]


class PublicSurveyRead(BaseModel):
    survey_id: uuid.UUID
    title: str
    description: Optional[str] = None
    public_slug: str
    version: SurveyVersionRead
