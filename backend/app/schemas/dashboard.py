from datetime import datetime
from typing import Any, Dict, List, Optional
import uuid

from pydantic import BaseModel


class ActivityItem(BaseModel):
    id: uuid.UUID
    action: str
    entity_type: str
    entity_id: Optional[str] = None
    actor_email: Optional[str] = None
    actor_name: Optional[str] = None
    details: Optional[Dict[str, Any]] = None
    created_at: datetime


class StatusCount(BaseModel):
    name: str
    value: int


class AdminDashboardSummary(BaseModel):
    total_users: int
    total_surveyors: int
    total_collaborators: int
    pending_approvals: int
    total_surveys: int
    active_surveys: int
    draft_surveys: int
    closed_surveys: int
    pending_assignments: int
    completed_assignments: int
    overdue_assignments: int
    total_responses: int
    active_field_sessions: int
    survey_status_breakdown: List[StatusCount]
    recent_activities: List[ActivityItem]


class SurveyorDashboardSummary(BaseModel):
    assigned_surveys: int
    pending_assignments: int
    completed_assignments: int
    published_surveys_available: int
    recent_activities: List[ActivityItem]


class CollaboratorDashboardSummary(BaseModel):
    accessible_surveys: int
    active_surveys: int
    total_responses: int
    recent_activities: List[ActivityItem]
