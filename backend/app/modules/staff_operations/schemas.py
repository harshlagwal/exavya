"""Pydantic schemas for staff operations: candidates, attempts, paper review, and result publishing."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel


class StaffCandidateItem(BaseModel):
    user_id: UUID
    email: str
    full_name: str | None
    institution_name: str | None
    programme: str | None
    account_status: str
    email_verified: bool
    attempts_count: int
    created_at: datetime


class StaffAttemptItem(BaseModel):
    attempt_id: UUID
    candidate_user_id: UUID
    candidate_name: str | None
    candidate_email: str
    assessment_title: str
    subject_name: str
    status: str
    started_at: datetime
    submitted_at: datetime | None
    warning_count: int
    score: float | None
    max_score: float | None
    correct_count: int | None
    incorrect_count: int | None
    unanswered_count: int | None
    release_status: str | None
    review_status: str | None


class StaffPaperOption(BaseModel):
    option_id: UUID
    option_key: str
    text: str


class StaffPaperQuestionItem(BaseModel):
    position: int
    stem: str
    marks: float
    selected_option_id: UUID | None
    correct_option_id: UUID | None
    is_correct: bool | None
    options: list[StaffPaperOption]


class StaffProctoringEventItem(BaseModel):
    event_type: str
    source: str
    confidence: float | None
    server_received_at: datetime


class StaffAttemptPaperResponse(BaseModel):
    attempt_id: UUID
    candidate_name: str | None
    candidate_email: str
    assessment_title: str
    status: str
    warning_count: int
    submission_reason: str | None
    score: float | None
    max_score: float | None
    release_status: str | None
    proctoring_events: list[StaffProctoringEventItem]
    questions: list[StaffPaperQuestionItem]


class PublishResultRequest(BaseModel):
    release_status: Literal["RELEASED", "WITHHELD"]


class PublishResultResponse(BaseModel):
    attempt_id: UUID
    release_status: str


class StaffBankQuestionItem(BaseModel):
    question_id: UUID
    version_id: UUID
    stem: str
    difficulty: str
    status: str
    marks: float
    correct_option_key: str | None
    options: list[StaffPaperOption]


class AssignAllRequest(BaseModel):
    duration_days: int = 30
    attempt_limit: int = 1


class AssignAllResponse(BaseModel):
    assessment_id: UUID
    assigned_count: int


class StaffBroadcastNotificationRequest(BaseModel):
    category: Literal["SYSTEM", "ASSIGNMENT", "RESULT"] = "SYSTEM"
    title: str
    body: str
    action_url: str | None = None
    target_user_id: UUID | None = None


class StaffBroadcastNotificationResponse(BaseModel):
    sent_count: int


class ExaminationSummaryMetrics(BaseModel):
    total_attempts: int
    completed_attempts: int
    pending_review: int
    under_review: int
    additional_info_requested: int
    reviewed_cases: int


class ExaminationAttemptRow(BaseModel):
    attempt_id: UUID
    candidate_user_id: UUID
    candidate_name: str | None
    candidate_email: str
    institution_id: UUID | None
    institution_name: str | None
    programme: str | None
    assessment_id: UUID
    assessment_title: str
    subject_name: str
    started_at: datetime
    submitted_at: datetime | None
    duration_seconds: int | None
    status: str
    score: float | None
    max_score: float | None
    warning_count: int
    evidence_count: int
    evidence_available_count: int
    evidence_failed_count: int
    review_case_id: UUID | None
    review_status: str | None
    review_decision: str | None


class ExaminationAttemptsResponse(BaseModel):
    summary: ExaminationSummaryMetrics
    items: list[ExaminationAttemptRow]
    total: int
    page: int
    page_size: int
    total_pages: int


class DossierCandidateOverview(BaseModel):
    attempt_id: UUID
    candidate_user_id: UUID
    candidate_name: str | None
    candidate_email: str
    institution_name: str | None
    programme: str | None
    assessment_id: UUID
    assessment_title: str
    subject_name: str
    started_at: datetime
    submitted_at: datetime | None
    duration_seconds: int | None
    status: str
    submission_reason: str | None
    warning_count: int
    review_status: str | None


class DossierResultsSection(BaseModel):
    score: float | None
    max_score: float | None
    correct_count: int | None
    incorrect_count: int | None
    unanswered_count: int | None
    release_status: str | None
    questions: list[StaffPaperQuestionItem]


class DossierTimelineItem(BaseModel):
    id: str
    category: Literal[
        "CV_DETECTION",
        "BROWSER_TELEMETRY",
        "CAMERA_CONNECTIVITY",
        "WARNING_ISSUED",
        "HUMAN_REVIEW",
    ]
    event_type: str
    source: str
    timestamp: datetime
    confidence: float | None = None
    camera_source: str | None = None
    warning_number: int | None = None
    evidence_status: str | None = None
    detail: str | None = None


class DossierEvidenceItem(BaseModel):
    evidence_id: UUID
    event_id: UUID | None
    evidence_type: str
    confidence: float | None
    camera_source: str
    captured_at: datetime | None
    received_at: datetime
    width: int | None
    height: int | None
    size_bytes: int
    storage_status: str
    review_status: str
    reviewer_id: UUID | None
    reviewed_at: datetime | None
    incident_number: int | None = None


class DossierDeviceSession(BaseModel):
    camera_state: str | None
    microphone_state: str | None
    browser_mode: str | None
    camera_disconnect_count: int
    fullscreen_exit_count: int
    visibility_hidden_count: int


class DossierReviewHistoryItem(BaseModel):
    audit_id: UUID
    action: str
    actor_user_id: UUID | None
    timestamp: datetime
    decision: str | None = None
    reason: str | None = None


class DossierAppealItem(BaseModel):
    id: UUID
    reason: str
    status: str
    resolution: str | None
    created_at: datetime


class DossierReviewSection(BaseModel):
    case_id: UUID | None
    priority: str | None
    status: str | None
    assigned_reviewer_id: UUID | None
    decision: str | None
    decision_reason: str | None
    reviewed_at: datetime | None
    created_at: datetime | None
    history: list[DossierReviewHistoryItem]
    appeals: list[DossierAppealItem]


class CandidateDossierResponse(BaseModel):
    overview: DossierCandidateOverview
    results: DossierResultsSection
    timeline: list[DossierTimelineItem]
    evidence_gallery: list[DossierEvidenceItem]
    device_session: DossierDeviceSession
    review_and_appeals: DossierReviewSection


class DossierReviewDecisionRequest(BaseModel):
    action: Literal["CONFIRMED", "DISMISSED", "INCONCLUSIVE", "REQUEST_EXPLANATION"]
    decision_reason: str
    evidence_id: UUID | None = None


class DossierReviewDecisionResponse(BaseModel):
    case_id: UUID
    attempt_id: UUID
    review_status: str
    decision: str | None
    decision_reason: str
    attempt_status: str
    reviewed_at: datetime
