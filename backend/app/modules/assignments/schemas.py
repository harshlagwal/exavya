"""Pydantic schemas for staff assignments and candidate assignment dashboard."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class CreateAssignmentRequest(BaseModel):
    """Staff payload to assign a published assessment to a candidate or institution."""

    model_config = ConfigDict(extra="forbid")

    assessment_id: UUID
    candidate_user_id: UUID | None = None
    institution_id: UUID | None = None
    opens_at: datetime
    closes_at: datetime
    attempt_limit: int = Field(default=1, ge=1, le=10)

    @model_validator(mode="after")
    def validate_window_and_target(self) -> CreateAssignmentRequest:
        if self.closes_at <= self.opens_at:
            raise ValueError("closes_at must be after opens_at.")
        if self.candidate_user_id is None and self.institution_id is None:
            raise ValueError("Either candidate_user_id or institution_id must be provided.")
        return self


class AssignmentSummary(BaseModel):
    """Staff assignment summary."""

    id: UUID
    assessment_id: UUID
    candidate_user_id: UUID | None = None
    institution_id: UUID | None = None
    opens_at: datetime
    closes_at: datetime
    attempt_limit: int
    status: str


class CandidateAssignmentItem(BaseModel):
    """Candidate-safe assignment dashboard item (never includes answer keys)."""

    assignment_id: UUID
    assessment_id: UUID
    title: str
    subject_name: str
    duration_seconds: int
    question_count: int
    opens_at: datetime
    closes_at: datetime
    attempt_limit: int
