"""Pydantic schemas for question banks, immutable question versions, and options."""

from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class CreateQuestionBankRequest(BaseModel):
    """Staff payload to create a question bank."""

    model_config = ConfigDict(extra="forbid")

    subject_id: UUID
    name: str = Field(min_length=2, max_length=200)


class QuestionBankItem(BaseModel):
    """Question bank summary DTO."""

    id: UUID
    subject_id: UUID
    name: str
    status: str


class QuestionOptionInput(BaseModel):
    """Option definition for a question version."""

    model_config = ConfigDict(extra="forbid")

    option_key: str = Field(min_length=1, max_length=16)
    content_json: dict[str, Any]


class CreateQuestionVersionRequest(BaseModel):
    """Staff payload to create a question (v1) or a new immutable version."""

    model_config = ConfigDict(extra="forbid")

    question_type: Literal["SINGLE_CHOICE_MCQ"] = "SINGLE_CHOICE_MCQ"
    stem_json: dict[str, Any]
    explanation_json: dict[str, Any] | None = None
    difficulty: Literal["EASY", "MEDIUM", "HARD"] = "MEDIUM"
    options: list[QuestionOptionInput] = Field(min_length=2, max_length=8)
    correct_option_key: str = Field(min_length=1, max_length=16)
    marks: float = Field(default=1.0, gt=0)
    negative_marks: float = Field(default=0.0, ge=0)

    @model_validator(mode="after")
    def validate_correct_option_exists(self) -> CreateQuestionVersionRequest:
        keys = [opt.option_key for opt in self.options]
        if len(keys) != len(set(keys)):
            raise ValueError("Option keys must be unique within a question version.")
        if self.correct_option_key not in keys:
            raise ValueError("correct_option_key must match one of the provided options.")
        return self


class QuestionVersionSummary(BaseModel):
    """Staff-only question version summary (still omits raw private key unless requested)."""

    question_id: UUID
    version_id: UUID
    version_no: int
    difficulty: str
    is_published: bool
    question_status: str
