"""Pydantic schemas for assessment authoring and blueprints."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class BlueprintRuleInput(BaseModel):
    """Single paper-drawing rule for an assessment."""

    model_config = ConfigDict(extra="forbid")

    question_bank_id: UUID
    difficulty: Literal["EASY", "MEDIUM", "HARD", "ANY"] = "ANY"
    questions_to_draw: int = Field(gt=0, le=200)
    marks_per_question: float = Field(default=1.0, gt=0)


class CreateAssessmentRequest(BaseModel):
    """Staff payload to create a configurable assessment and its blueprint."""

    model_config = ConfigDict(extra="forbid")

    subject_id: UUID
    title: str = Field(min_length=3, max_length=200)
    duration_seconds: int = Field(default=1200, gt=0, le=14400)
    question_count: int = Field(default=20, gt=0, le=200)
    pass_mark: float = Field(default=0.0, ge=0)
    blueprints: list[BlueprintRuleInput] = Field(min_length=1, max_length=20)


class AssessmentSummary(BaseModel):
    """Assessment summary DTO."""

    id: UUID
    subject_id: UUID
    title: str
    duration_seconds: int
    question_count: int
    pass_mark: float
    status: str
    published_at: datetime | None = None
