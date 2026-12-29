"""Candidate-safe DTOs for exam attempts, answers, and results."""

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class AttemptOptionDTO(BaseModel):
    """Candidate-safe option DTO (never includes correctness)."""

    option_id: UUID
    option_key: str
    content_json: dict[str, Any]
    display_position: int


class AttemptQuestionDTO(BaseModel):
    """Candidate-safe question DTO."""

    attempt_question_id: UUID
    position: int
    question_type: str
    stem_json: dict[str, Any]
    marks_snapshot: float
    options: list[AttemptOptionDTO]
    selected_option_id: UUID | None = None
    revision_no: int = 0


class AttemptStateResponse(BaseModel):
    """Server-authoritative attempt state, remaining seconds, and paper."""

    attempt_id: UUID
    assignment_id: UUID
    status: str
    started_at: datetime
    expires_at: datetime
    server_now: datetime
    seconds_remaining: int
    warning_count: int
    questions: list[AttemptQuestionDTO]


class SaveAnswerRequest(BaseModel):
    """Idempotent/revision-aware answer save request."""

    model_config = ConfigDict(extra="forbid")

    selected_option_id: UUID | None = None
    expected_revision: int | None = Field(default=None, ge=0)


class SaveAnswerResponse(BaseModel):
    """Server acknowledgement for saved answer."""

    attempt_question_id: UUID
    selected_option_id: UUID | None
    revision_no: int
    saved_at: datetime


class AttemptResultResponse(BaseModel):
    """Server-computed exam result summary."""

    attempt_id: UUID
    status: str
    score: float
    max_score: float
    correct_count: int
    incorrect_count: int
    unanswered_count: int
    graded_at: datetime
    release_status: str


class SubmitAttemptResponse(BaseModel):
    """Submission acknowledgement; withholds score fields unless result is RELEASED."""

    attempt_id: UUID
    status: str
    release_status: str
    result_available: bool
    message: str
    score: float | None = None
    max_score: float | None = None
    correct_count: int | None = None
    incorrect_count: int | None = None
    unanswered_count: int | None = None
    graded_at: datetime | None = None
