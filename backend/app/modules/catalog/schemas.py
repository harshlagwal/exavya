"""Pydantic schemas for subject catalog endpoints."""

from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class SubjectItem(BaseModel):
    """Subject response DTO."""

    id: UUID
    code: str
    name: str
    description: str | None = None
    is_active: bool


class CreateSubjectRequest(BaseModel):
    """Staff payload to create a new subject."""

    model_config = ConfigDict(extra="forbid")

    code: str = Field(min_length=2, max_length=64, pattern=r"^[A-Z0-9_]+$")
    name: str = Field(min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=1000)


class UpdateSubjectRequest(BaseModel):
    """Staff payload to update a subject or toggle active state."""

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=1000)
    is_active: bool | None = None
