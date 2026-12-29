"""Pydantic schemas for institution search, import batches, and review requests."""

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class InstitutionSearchItem(BaseModel):
    """Safe institution autocomplete item."""

    id: UUID
    canonical_name: str
    institution_type: str
    state_code: str
    district: str | None = None


class InstitutionSearchResponse(BaseModel):
    """Paginated autocomplete response."""

    items: list[InstitutionSearchItem]


class CreateInstitutionReviewRequest(BaseModel):
    """Candidate request for an unlisted institution."""

    model_config = ConfigDict(extra="forbid")

    submitted_name: str = Field(min_length=3, max_length=300)
    state_code: str = Field(min_length=2, max_length=16)


class InstitutionReviewItem(BaseModel):
    """Institution review request record."""

    id: UUID
    candidate_user_id: UUID
    submitted_name: str
    state_code: str
    status: str
    created_at: datetime


class ResolveInstitutionReviewRequest(BaseModel):
    """Staff decision on an unlisted institution request."""

    model_config = ConfigDict(extra="forbid")

    decision: Literal["APPROVED", "REJECTED"]
    institution_type: str = Field(default="COLLEGE", min_length=2, max_length=64)
    district: str | None = Field(default=None, max_length=120)


class InstitutionImportRecordInput(BaseModel):
    """Single source record in an official institution import batch."""

    model_config = ConfigDict(extra="forbid")

    source_record_id: str = Field(min_length=1, max_length=128)
    name: str = Field(min_length=2, max_length=300)
    institution_type: str = Field(min_length=2, max_length=64)
    state_code: str = Field(min_length=2, max_length=16)
    district: str | None = Field(default=None, max_length=120)
    aliases: list[str] = Field(default_factory=list, max_length=10)
    raw_payload: dict[str, Any] = Field(default_factory=dict)


class InstitutionImportBatchRequest(BaseModel):
    """Staff request to import a batch of official institution records."""

    model_config = ConfigDict(extra="forbid")

    source_code: Literal["AISHE", "UGC", "AICTE", "MANUAL"]
    records: list[InstitutionImportRecordInput] = Field(min_length=1, max_length=500)


class InstitutionImportBatchResponse(BaseModel):
    """Summary of an executed institution import batch."""

    batch_id: UUID
    source_code: str
    status: str
    records_seen: int
    records_created: int
    records_updated: int
    records_rejected: int
