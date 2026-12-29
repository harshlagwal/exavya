"""Question bank, immutable question versions, options, and private answer keys."""

from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    SmallInteger,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, uuid_pk


class QuestionBank(Base, TimestampMixin):
    """Organised bank of questions for a subject."""

    __tablename__ = "question_banks"
    __table_args__ = (
        CheckConstraint("status IN ('DRAFT', 'ACTIVE', 'ARCHIVED')", name="status_valid"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    subject_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.subjects.id", ondelete="RESTRICT"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False, server_default="ACTIVE")
    created_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="SET NULL"),
        nullable=True,
    )


class Question(Base, TimestampMixin):
    """Stable question identity pointing to its current version."""

    __tablename__ = "questions"
    __table_args__ = (
        CheckConstraint("status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')", name="status_valid"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    question_bank_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.question_banks.id", ondelete="CASCADE"),
        nullable=False,
    )
    current_version_id: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True), nullable=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, server_default="DRAFT")
    created_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="SET NULL"),
        nullable=True,
    )


class QuestionVersion(Base):
    """Immutable versioned question content."""

    __tablename__ = "question_versions"
    __table_args__ = (
        UniqueConstraint("question_id", "version_no", name="uq_question_version_no"),
        CheckConstraint("question_type IN ('SINGLE_CHOICE_MCQ')", name="question_type_valid"),
        CheckConstraint("difficulty IN ('EASY', 'MEDIUM', 'HARD')", name="difficulty_valid"),
        CheckConstraint("version_no >= 1", name="version_no_positive"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    question_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.questions.id", ondelete="CASCADE"),
        nullable=False,
    )
    version_no: Mapped[int] = mapped_column(Integer, nullable=False)
    question_type: Mapped[str] = mapped_column(
        String(32), nullable=False, server_default="SINGLE_CHOICE_MCQ"
    )
    stem_json: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    explanation_json: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    difficulty: Mapped[str] = mapped_column(String(16), nullable=False, server_default="MEDIUM")
    is_published: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class QuestionOption(Base):
    """Answer option attached to a specific question version."""

    __tablename__ = "question_options"
    __table_args__ = (
        UniqueConstraint("question_version_id", "option_key", name="uq_version_option_key"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    question_version_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.question_versions.id", ondelete="CASCADE"),
        nullable=False,
    )
    option_key: Mapped[str] = mapped_column(String(16), nullable=False)
    content_json: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    display_order: Mapped[int] = mapped_column(SmallInteger, nullable=False)


class QuestionAnswerKey(Base):
    """Private scoring key; never serialized to candidate-facing DTOs."""

    __tablename__ = "question_answer_keys"
    __table_args__ = (
        CheckConstraint("marks > 0", name="marks_positive"),
        CheckConstraint("negative_marks >= 0", name="negative_marks_non_negative"),
        {"schema": "private"},
    )

    question_version_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.question_versions.id", ondelete="CASCADE"),
        primary_key=True,
    )
    correct_option_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.question_options.id", ondelete="RESTRICT"),
        nullable=False,
    )
    marks: Mapped[float] = mapped_column(Float, nullable=False, server_default="1.0")
    negative_marks: Mapped[float] = mapped_column(Float, nullable=False, server_default="0.0")
