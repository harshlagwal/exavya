"""Pydantic schemas for human proctoring review queue."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ReviewCaseItem(BaseModel):
    """Review case summary for proctors."""

    id: UUID
    attempt_id: UUID
    status: str
    priority: str
    decision: str | None = None
    decision_reason: str | None = None
    reviewed_at: datetime | None = None
    created_at: datetime


class DecideReviewCaseRequest(BaseModel):
    """Reviewer decision payload (supports both legacy decision and Phase 3 actions)."""

    model_config = ConfigDict(extra="forbid")

    decision: Literal["CLEARED", "CONFIRMED_VIOLATION", "INCONCLUSIVE"] | None = None
    action: (
        Literal["CONFIRMED", "DISMISSED", "INCONCLUSIVE", "REQUEST_EXPLANATION"] | None
    ) = None
    decision_reason: str = Field(min_length=5, max_length=2000)
    evidence_id: UUID | None = None


class ReopenReviewCaseRequest(BaseModel):
    """Request to reopen a closed review case with mandatory audit reason."""

    model_config = ConfigDict(extra="forbid")

    reason: str = Field(min_length=5, max_length=2000)
