"""Exam attempts, immutable paper snapshots, answers, and server-computed results."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, uuid_pk


class ExamAttempt(Base):
    """Server-authoritative exam attempt lifecycle."""

    __tablename__ = "exam_attempts"
    __table_args__ = (
        CheckConstraint(
            "status IN ('CREATED', 'IN_PROGRESS', 'SUBMITTED', 'TIMED_OUT', "
            "'AUTO_SUBMITTED', 'GRADED', 'UNDER_REVIEW', 'FINAL')",
            name="status_valid",
        ),
        CheckConstraint("warning_count >= 0", name="warning_count_non_negative"),
        CheckConstraint("expires_at > started_at", name="expires_after_started"),
        UniqueConstraint(
            "assignment_id",
            "candidate_user_id",
            "idempotency_key",
            name="uq_attempt_idempotency",
        ),
        Index(
            "uq_active_attempt_per_assignment",
            "assignment_id",
            "candidate_user_id",
            unique=True,
            postgresql_where=text("status IN ('CREATED', 'IN_PROGRESS')"),
        ),
        Index("ix_exam_attempts_candidate_started", "candidate_user_id", "started_at"),
        Index("ix_exam_attempts_assignment_status", "assignment_id", "status"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    assignment_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.assessment_assignments.id", ondelete="RESTRICT"),
        nullable=False,
    )
    candidate_user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="CASCADE"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(String(24), nullable=False, server_default="IN_PROGRESS")
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    submission_reason: Mapped[str | None] = mapped_column(String(64), nullable=True)
    policy_version: Mapped[str] = mapped_column(String(32), nullable=False, server_default="v1")
    warning_count: Mapped[int] = mapped_column(SmallInteger, nullable=False, server_default="0")
    idempotency_key: Mapped[str] = mapped_column(String(128), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class AttemptQuestion(Base):
    """Immutable question version and position snapshot for an attempt."""

    __tablename__ = "attempt_questions"
    __table_args__ = (
        UniqueConstraint("attempt_id", "position", name="uq_attempt_question_position"),
        CheckConstraint("position >= 1", name="position_positive"),
        CheckConstraint("marks_snapshot > 0", name="marks_positive"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    attempt_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.exam_attempts.id", ondelete="CASCADE"),
        nullable=False,
    )
    question_version_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.question_versions.id", ondelete="RESTRICT"),
        nullable=False,
    )
    position: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    marks_snapshot: Mapped[float] = mapped_column(Float, nullable=False, server_default="1.0")


class AttemptQuestionOptionOrder(Base):
    """Randomised option display order snapshot for an attempt question."""

    __tablename__ = "attempt_question_option_order"
    __table_args__ = (
        UniqueConstraint(
            "attempt_question_id", "display_position", name="uq_attempt_q_option_pos"
        ),
        CheckConstraint("display_position >= 1", name="display_position_positive"),
        {"schema": "app"},
    )

    attempt_question_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.attempt_questions.id", ondelete="CASCADE"),
        primary_key=True,
    )
    option_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.question_options.id", ondelete="RESTRICT"),
        primary_key=True,
    )
    display_position: Mapped[int] = mapped_column(SmallInteger, nullable=False)


class AttemptAnswer(Base):
    """Latest candidate answer for an attempt question with optimistic revision."""

    __tablename__ = "attempt_answers"
    __table_args__ = (
        UniqueConstraint("attempt_id", "attempt_question_id", name="uq_attempt_answer_question"),
        CheckConstraint("revision_no >= 1", name="revision_positive"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    attempt_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.exam_attempts.id", ondelete="CASCADE"),
        nullable=False,
    )
    attempt_question_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.attempt_questions.id", ondelete="CASCADE"),
        nullable=False,
    )
    selected_option_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.question_options.id", ondelete="RESTRICT"),
        nullable=True,
    )
    revision_no: Mapped[int] = mapped_column(Integer, nullable=False, server_default="1")
    saved_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class AttemptResult(Base):
    """Stable server-computed result snapshot."""

    __tablename__ = "attempt_results"
    __table_args__ = (
        CheckConstraint(
            "release_status IN ('PENDING_RELEASE', 'RELEASED', 'WITHHELD')",
            name="release_status_valid",
        ),
        {"schema": "app"},
    )

    attempt_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.exam_attempts.id", ondelete="CASCADE"),
        primary_key=True,
    )
    score: Mapped[float] = mapped_column(Float, nullable=False)
    max_score: Mapped[float] = mapped_column(Float, nullable=False)
    correct_count: Mapped[int] = mapped_column(Integer, nullable=False)
    incorrect_count: Mapped[int] = mapped_column(Integer, nullable=False)
    unanswered_count: Mapped[int] = mapped_column(Integer, nullable=False)
    graded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    release_status: Mapped[str] = mapped_column(
        String(24), nullable=False, server_default="RELEASED"
    )
