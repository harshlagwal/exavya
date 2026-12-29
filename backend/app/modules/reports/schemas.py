"""Pydantic schemas for Phase 4 Candidate Examination Reports & Secure Publication."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ReportEligibilityResponse(BaseModel):
    eligible_for_publication: bool
    eligible_for_draft: bool
    blocking_reasons: list[str]
    attempt_status: str
    release_status: str | None = None
    review_status: str | None = None
    review_decision: str | None = None


class ReportVersionItem(BaseModel):
    id: UUID
    attempt_id: UUID
    candidate_user_id: UUID
    report_version: int
    report_status: str
    pdf_sha256: str
    pdf_size_bytes: int
    selected_evidence_ids: list[str]
    release_status_snapshot: str | None = None
    review_decision_snapshot: str | None = None
    staff_explanation_snapshot: str | None = None
    publication_reason: str | None = None
    revocation_reason: str | None = None
    generated_at: datetime
    published_at: datetime | None = None
    superseded_at: datetime | None = None
    revoked_at: datetime | None = None
    retention_until: datetime


class StaffAttemptReportOverview(BaseModel):
    eligibility: ReportEligibilityResponse
    reports: list[ReportVersionItem]


class GenerateDraftReportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    selected_evidence_ids: list[UUID] = Field(default_factory=list, max_length=12)
    staff_explanation: str | None = Field(default=None, max_length=2000)


class PublishReportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    publication_reason: str = Field(min_length=5, max_length=2000)
    confirm_publication: bool = True


class RevokeReportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    revocation_reason: str = Field(min_length=5, max_length=2000)


class CandidateReportItem(BaseModel):
    id: UUID
    attempt_id: UUID
    assessment_title: str
    subject_name: str
    attempt_date: datetime
    report_version: int
    report_status: str
    published_at: datetime
    review_decision: str | None = None
    staff_explanation: str | None = None
    release_status: str | None = None
    score: float | None = None
    max_score: float | None = None
    pdf_sha256: str
    pdf_size_bytes: int
    selected_evidence_count: int
