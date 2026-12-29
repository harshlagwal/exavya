"""Schemas for /me and /me/profile."""

from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class MeResponse(BaseModel):
    """Authenticated user summary safe for UI consumption."""

    user_id: UUID
    email: str
    roles: list[str]
    permissions: list[str]
    full_name: str | None = None
    institution_id: UUID | None = None
    institution_name: str | None = None
    programme: str | None = None


class UpdateCandidateProfileRequest(BaseModel):
    """Allowed candidate profile update fields."""

    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, min_length=2, max_length=200)
    institution_id: UUID | None = None
    other_institution_name: str | None = Field(default=None, min_length=2, max_length=300)
    other_institution_state: str | None = Field(default=None, min_length=2, max_length=16)
    programme: str | None = Field(default=None, max_length=120)
    study_year: int | None = Field(default=None, ge=1, le=10)
    semester: int | None = Field(default=None, ge=1, le=20)
