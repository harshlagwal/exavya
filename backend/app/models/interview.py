"""ORM models for the AI Interview Module (isolated from exam assessment tables)."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, uuid_pk


class Interview(Base):
    """One voice-based AI interview session per candidate attempt."""

    __tablename__ = "interviews"
    __table_args__ = (
        CheckConstraint(
            "status IN ('CREATED', 'RESUME_PROCESSING', 'READY', 'IN_PROGRESS', "
            "'PROCESSING', 'AI_REVIEW_READY', 'STAFF_REVIEW', 'PUBLISHED', "
            "'FAILED', 'CANCELLED')",
            name="interview_status_valid",
        ),
        CheckConstraint("language IN ('en-IN', 'hi-IN')", name="interview_language_valid"),
        CheckConstraint(
            "staff_decision IS NULL OR staff_decision IN ('ACCEPTED', 'REJECTED', 'HOLD')",
            name="interview_staff_decision_valid",
        ),
        Index("ix_interviews_user_created", "user_id", "created_at"),
        Index("ix_interviews_status_created", "status", "created_at"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="CASCADE"),
        nullable=False,
    )
    discipline: Mapped[str] = mapped_column(String(64), nullable=False, server_default="General")
    role_title: Mapped[str | None] = mapped_column(String(120), nullable=True)
    language: Mapped[str] = mapped_column(String(16), nullable=False, server_default="en-IN")
    resume_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    resume_summary_encrypted: Mapped[str | None] = mapped_column(Text, nullable=True)
    consent_accepted: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")
    status: Mapped[str] = mapped_column(String(24), nullable=False, server_default="CREATED")
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    ai_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    score_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    ai_report_encrypted: Mapped[str | None] = mapped_column(Text, nullable=True)
    final_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    staff_decision: Mapped[str | None] = mapped_column(String(24), nullable=True)
    staff_feedback: Mapped[str | None] = mapped_column(Text, nullable=True)
    published_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )


class InterviewQuestion(Base):
    """Individual AI-generated or rubric question asked during an interview session."""

    __tablename__ = "interview_questions"
    __table_args__ = (
        CheckConstraint(
            "difficulty_level IN ('basic', 'intermediate', 'role-relevant')",
            name="interview_question_difficulty_valid",
        ),
        Index("ix_interview_questions_interview_seq", "interview_id", "sequence_number"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    interview_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.interviews.id", ondelete="CASCADE"),
        nullable=False,
    )
    sequence_number: Mapped[int] = mapped_column(Integer, nullable=False)
    difficulty_level: Mapped[str] = mapped_column(
        String(24), nullable=False, server_default="basic"
    )
    question_text: Mapped[str] = mapped_column(Text, nullable=False)
    audio_key: Mapped[str | None] = mapped_column(String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class InterviewAnswer(Base):
    """Encrypted candidate transcript response for a single interview question."""

    __tablename__ = "interview_answers"
    __table_args__ = (
        Index("ix_interview_answers_question_id", "question_id", unique=True),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    question_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.interview_questions.id", ondelete="CASCADE"),
        nullable=False,
    )
    transcript_encrypted: Mapped[str] = mapped_column(Text, nullable=False)
    duration_sec: Mapped[float] = mapped_column(Float, nullable=False, server_default="0")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class InterviewEvaluation(Base):
    """Versioned AI advisory or Staff human-review evaluation record for an interview."""

    __tablename__ = "interview_evaluations"
    __table_args__ = (
        CheckConstraint("evaluator_type IN ('AI', 'STAFF')", name="interview_evaluator_valid"),
        Index("ix_interview_evaluations_interview_id", "interview_id"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    interview_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.interviews.id", ondelete="CASCADE"),
        nullable=False,
    )
    evaluator_type: Mapped[str] = mapped_column(String(16), nullable=False)
    evaluator_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    evaluation_version: Mapped[int] = mapped_column(Integer, nullable=False, server_default="1")
    score: Mapped[float] = mapped_column(Float, nullable=False)
    feedback_encrypted: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
