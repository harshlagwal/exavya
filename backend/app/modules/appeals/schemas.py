"""Pydantic schemas for Phase 5 Candidate Appeals & Staff Resolution."""

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

AppealCategoryLiteral = Literal[
    "INCORRECT_PROCTORING_DETECTION",
    "EVIDENCE_DOES_NOT_SUPPORT_DECISION",
    "WRONG_EXAMINATION_OUTCOME",
    "TECHNICAL_ISSUE",
    "OTHER",
]

AppealDecisionLiteral = Literal[
    "UPHELD",
    "OVERTURNED",
    "PARTIALLY_UPHELD",
    "INCONCLUSIVE",
]


class SubmitReportAppealRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    report_id: UUID
    appeal_category: AppealCategoryLiteral
    reason: str = Field(min_length=10, max_length=3000)
    incident_references: list[str] = Field(default_factory=list, max_length=20)
    idempotency_key: str | None = Field(default=None, min_length=4, max_length=128)


class ProvideAppealInfoRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    additional_info: str = Field(min_length=5, max_length=3000)


class CandidateAppealDetailItem(BaseModel):
    id: UUID
    attempt_id: UUID
    report_id: UUID | None = None
    report_version: int | None = None
    assessment_title: str
    appeal_category: str
    reason: str
    incident_references: list[str]
    status: str
    decision: str | None = None
    decision_explanation: str | None = None
    info_request_prompt: str | None = None
    candidate_additional_info: str | None = None
    status_history: list[dict[str, Any]]
    resolved_at: datetime | None = None
    created_at: datetime
    deadline_note: str = (
        "No fixed appeal submission deadline is currently configured by the institution."
    )


class StaffAppealsSummary(BaseModel):
    total_appeals: int
    newly_submitted: int
    under_review: int
    awaiting_info: int
    resolved: int
    overturned: int


class StaffAppealQueueItem(BaseModel):
    appeal_id: UUID
    attempt_id: UUID
    report_id: UUID | None = None
    report_version: int | None = None
    candidate_user_id: UUID
    candidate_name: str | None = None
    candidate_email: str
    assessment_title: str
    appeal_category: str
    status: str
    decision: str | None = None
    assigned_reviewer_id: UUID | None = None
    submitted_at: datetime
    resolved_at: datetime | None = None


class StaffAppealsListResponse(BaseModel):
    summary: StaffAppealsSummary
    total: int
    page: int
    page_size: int
    items: list[StaffAppealQueueItem]


class StaffAppealDossierResponse(BaseModel):
    appeal: CandidateAppealDetailItem
    candidate_name: str | None = None
    candidate_email: str
    assessment_title: str
    subject_name: str
    attempt_status: str
    published_report_status: str | None = None
    published_report_at: datetime | None = None
    published_report_sha256: str | None = None
    original_review_case_id: UUID | None = None
    original_review_status: str | None = None
    original_review_decision: str | None = None
    original_review_reason: str | None = None
    original_reviewed_at: datetime | None = None
    result_release_status: str | None = None
    result_score: float | None = None
    result_max_score: float | None = None
    proctoring_events: list[dict[str, Any]]
    evidence_items: list[dict[str, Any]]


class RequestAppealInfoPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    prompt: str = Field(min_length=5, max_length=2000)


class DecideAppealPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: AppealDecisionLiteral
    decision_explanation: str = Field(min_length=10, max_length=3000)
    supporting_reasoning: str | None = Field(default=None, max_length=2000)
    confirm_decision: bool = True
    reopen_underlying_review: bool = False
    reopen_reason: str | None = Field(default=None, max_length=1000)
    generate_revised_report: bool = False
