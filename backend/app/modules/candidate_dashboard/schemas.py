"""Pydantic schemas for candidate dashboard attempts, notifications, readiness, and appeals."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel


class CandidateAttemptItem(BaseModel):
    attempt_id: UUID
    assignment_id: UUID
    assessment_id: UUID
    assessment_title: str
    subject_name: str
    status: str
    started_at: datetime
    expires_at: datetime
    submitted_at: datetime | None
    warning_count: int
    score: float | None
    max_score: float | None
    release_status: str | None
    review_status: str | None


class CandidateNotificationItem(BaseModel):
    id: UUID
    category: str
    title: str
    body: str
    action_url: str | None
    is_read: bool
    created_at: datetime


class CandidateNotificationsResponse(BaseModel):
    unread_count: int
    items: list[CandidateNotificationItem]


class CandidateReadinessSummary(BaseModel):
    account_status: str
    email_verified: bool
    institution_name: str | None
    institution_code: str | None
    programme: str | None
    latest_consent_version: str | None
    consent_accepted_at: datetime | None
    latest_proctoring_browser_mode: str | None
    latest_camera_state: str | None
    latest_microphone_state: str | None


class CandidateAppealItem(BaseModel):
    id: UUID
    attempt_id: UUID
    assessment_title: str
    reason: str
    status: str
    resolution: str | None
    created_at: datetime


class CandidateSubjectAnalyticsItem(BaseModel):
    subject_name: str
    attempts_count: int
    average_percentage: float
    total_correct: int
    total_incorrect: int
    total_unanswered: int


class CandidateAnalyticsResponse(BaseModel):
    released_count: int
    overall_average_percentage: float
    subjects: list[CandidateSubjectAnalyticsItem]
