from datetime import datetime
from typing import List, Optional
import uuid

from pydantic import BaseModel, ConfigDict, Field

from app.models.field_live import NotificationType


class GpsPingRequest(BaseModel):
    field_session_id: uuid.UUID
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    accuracy_meters: Optional[float] = Field(default=None, ge=0)
    speed: Optional[float] = Field(default=None, ge=0, le=100)
    heading: Optional[float] = Field(default=None, ge=0, le=360)
    captured_at: Optional[datetime] = None


class LiveSurveyorLocationRead(BaseModel):
    surveyor_id: uuid.UUID
    surveyor_name: str
    surveyor_email: str
    field_session_id: Optional[uuid.UUID] = None
    latitude: float
    longitude: float
    accuracy_meters: Optional[float] = None
    is_tracking: bool
    recorded_at: datetime


class LocationHistoryPointRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    surveyor_id: uuid.UUID
    field_session_id: uuid.UUID
    latitude: float
    longitude: float
    accuracy_meters: Optional[float] = None
    recorded_at: datetime


class FieldVisitRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    field_session_id: uuid.UUID
    surveyor_id: uuid.UUID
    assignment_id: Optional[uuid.UUID] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    accuracy_meters: Optional[float] = None
    location_label: Optional[str] = None
    visited_at: datetime
    surveyor_name: Optional[str] = None


class TeamCreate(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    description: Optional[str] = Field(default=None, max_length=1000)


class TeamMemberAdd(BaseModel):
    user_id: uuid.UUID
    role_in_team: str = Field(default="member", max_length=50)


class TeamMemberRead(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    role_in_team: str
    joined_at: datetime
    full_name: Optional[str] = None
    email: Optional[str] = None
    user_role: Optional[str] = None


class TeamRead(BaseModel):
    id: uuid.UUID
    name: str
    description: Optional[str] = None
    created_at: datetime
    members: List[TeamMemberRead] = Field(default_factory=list)


class PermissionGrantRequest(BaseModel):
    user_id: uuid.UUID
    survey_id: Optional[uuid.UUID] = None
    team_id: Optional[uuid.UUID] = None
    permission_key: str = Field(min_length=2, max_length=80)


class PermissionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    survey_id: Optional[uuid.UUID] = None
    team_id: Optional[uuid.UUID] = None
    permission_key: str
    created_at: datetime
    user_email: Optional[str] = None
    user_name: Optional[str] = None


class NotificationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    message: str
    notification_type: NotificationType
    is_read: bool
    link_url: Optional[str] = None
    created_at: datetime
