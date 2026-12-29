"""Pydantic schemas for candidate feedback, staff moderation, and public reviews."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

FeedbackTargetType = Literal["EXAM", "INTERVIEW"]
DisplayNameMode = Literal["FIRST_NAME", "VERIFIED"]
ModerationStatus = Literal["PENDING", "APPROVED", "HIDDEN"]
HideReasonCategory = Literal["ABUSE", "SPAM", "PERSONAL_INFO", "IRRELEVANT"]
ModerationAction = Literal["APPROVE", "HIDE", "UNPUBLISH"]


class SubmitFeedbackRequest(BaseModel):
    target_type: FeedbackTargetType
    target_id: UUID
    overall_rating: int = Field(ge=1, le=5)
    sub_rating_1: int | None = Field(default=None, ge=1, le=5)
    sub_rating_2: int | None = Field(default=None, ge=1, le=5)
    sub_rating_3: int | None = Field(default=None, ge=1, le=5)
    comment: str | None = Field(default=None, max_length=500)
    publish_permission: bool = False
    display_name_mode: DisplayNameMode = "VERIFIED"

    @field_validator("comment")
    @classmethod
    def _clean_comment(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class UpdateFeedbackPermissionRequest(BaseModel):
    publish_permission: bool
    display_name_mode: DisplayNameMode = "VERIFIED"


class CandidateFeedbackOut(BaseModel):
    id: UUID
    target_type: FeedbackTargetType
    target_id: UUID
    overall_rating: int
    sub_rating_1: int | None
    sub_rating_2: int | None
    sub_rating_3: int | None
    comment: str | None
    publish_permission: bool
    display_name_mode: DisplayNameMode
    moderation_status: ModerationStatus
    created_at: datetime


class ModerateFeedbackRequest(BaseModel):
    action: ModerationAction
    reason: HideReasonCategory | None = None


class StaffFeedbackItemOut(BaseModel):
    """Strict staff DTO — intentionally omits candidate identity and exam/interview score."""

    id: UUID
    target_type: FeedbackTargetType
    overall_rating: int
    sub_rating_1: int | None
    sub_rating_2: int | None
    sub_rating_3: int | None
    comment: str | None
    contains_pii: bool
    publish_permission: bool
    moderation_status: ModerationStatus
    moderation_reason: HideReasonCategory | None
    created_at: datetime
    moderated_at: datetime | None


class RatingBucket(BaseModel):
    rating: int
    count: int


class StaffFeedbackSummaryOut(BaseModel):
    average_rating: float
    total_ratings: int
    distinct_candidates: int
    distribution: list[RatingBucket]
    items: list[StaffFeedbackItemOut]
    total_filtered: int


class PublicReviewItemOut(BaseModel):
    """Strict public DTO — never exposes email, institution, score, or any user/target IDs."""

    display_label: str
    target_type: FeedbackTargetType
    overall_rating: int
    comment: str
    created_at: str


class PublicFeedbackSummaryOut(BaseModel):
    visible: bool
    average_rating: float
    total_ratings: int
    distinct_candidates: int
    reviews: list[PublicReviewItemOut]
    has_more: bool
