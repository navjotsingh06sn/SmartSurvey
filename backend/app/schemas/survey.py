from datetime import datetime
from typing import Any, Dict, List, Optional
import uuid

from pydantic import BaseModel, ConfigDict, Field

from app.models.survey import QuestionType, SurveyStatus


class QuestionOptionCreate(BaseModel):
    option_text: str = Field(min_length=1, max_length=255)
    option_value: Optional[str] = Field(default=None, max_length=255)
    order_index: int = 0


class QuestionOptionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    option_text: str
    option_value: str
    order_index: int


class QuestionCreate(BaseModel):
    question_text: str = Field(min_length=1, max_length=2000)
    question_type: QuestionType = QuestionType.SHORT_TEXT
    is_required: bool = False
    order_index: int = 0
    settings_json: Optional[Dict[str, Any]] = None
    options: List[QuestionOptionCreate] = Field(default_factory=list)


class QuestionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    question_text: str
    question_type: QuestionType
    is_required: bool
    order_index: int
    settings_json: Optional[Dict[str, Any]] = None
    options: List[QuestionOptionRead] = Field(default_factory=list)


class SurveyVersionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    version_number: int
    title: str
    description: Optional[str] = None
    is_published: bool
    published_at: Optional[datetime] = None
    created_at: datetime
    questions: List[QuestionRead] = Field(default_factory=list)


class SurveyCreate(BaseModel):
    title: str = Field(min_length=2, max_length=255)
    description: Optional[str] = Field(default=None, max_length=2000)
    questions: List[QuestionCreate] = Field(default_factory=list)


class SurveyUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=255)
    description: Optional[str] = Field(default=None, max_length=2000)
    status: Optional[SurveyStatus] = None


class SurveyListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    description: Optional[str] = None
    status: SurveyStatus
    public_slug: str
    current_version_number: int
    created_by: uuid.UUID
    created_at: datetime
    updated_at: datetime


class SurveyDetailRead(SurveyListItem):
    versions: List[SurveyVersionRead] = Field(default_factory=list)


class SurveyVersionSaveQuestionsRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=255)
    description: Optional[str] = Field(default=None, max_length=2000)
    questions: List[QuestionCreate] = Field(default_factory=list)


class SurveyVersionCreateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=255)
    description: Optional[str] = Field(default=None, max_length=2000)
    copy_from_version: Optional[int] = None

