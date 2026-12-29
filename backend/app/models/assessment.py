"""Assessment templates, blueprints, and candidate/institution assignments."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    func,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, uuid_pk


class Assessment(Base, TimestampMixin):
    """Configurable test definition (default 20 questions / 20 minutes, never hard-coded)."""

    __tablename__ = "assessments"
    __table_args__ = (
        CheckConstraint("duration_seconds > 0", name="duration_positive"),
        CheckConstraint("question_count > 0", name="question_count_positive"),
        CheckConstraint("pass_mark >= 0", name="pass_mark_non_negative"),
        CheckConstraint("status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')", name="status_valid"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    subject_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.subjects.id", ondelete="RESTRICT"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False, server_default="1200")
    question_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default="20")
    pass_mark: Mapped[float] = mapped_column(Float, nullable=False, server_default="0.0")
    status: Mapped[str] = mapped_column(String(24), nullable=False, server_default="DRAFT")
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="SET NULL"),
        nullable=True,
    )


class AssessmentBlueprint(Base):
    """Paper-drawing rule linking an assessment to a question bank and difficulty."""

    __tablename__ = "assessment_blueprints"
    __table_args__ = (
        CheckConstraint("difficulty IN ('EASY', 'MEDIUM', 'HARD', 'ANY')", name="difficulty_valid"),
        CheckConstraint("questions_to_draw > 0", name="questions_to_draw_positive"),
        CheckConstraint("marks_per_question > 0", name="marks_per_question_positive"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    assessment_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.assessments.id", ondelete="CASCADE"),
        nullable=False,
    )
    question_bank_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.question_banks.id", ondelete="RESTRICT"),
        nullable=False,
    )
    difficulty: Mapped[str] = mapped_column(String(16), nullable=False, server_default="ANY")
    questions_to_draw: Mapped[int] = mapped_column(Integer, nullable=False)
    marks_per_question: Mapped[float] = mapped_column(Float, nullable=False, server_default="1.0")


class AssessmentAssignment(Base):
    """Eligibility and availability window for candidates or institutions."""

    __tablename__ = "assessment_assignments"
    __table_args__ = (
        CheckConstraint("closes_at > opens_at", name="closes_after_opens"),
        CheckConstraint("attempt_limit > 0", name="attempt_limit_positive"),
        CheckConstraint("status IN ('DRAFT', 'PUBLISHED', 'CLOSED')", name="status_valid"),
        CheckConstraint(
            "candidate_user_id IS NOT NULL OR institution_id IS NOT NULL",
            name="target_required",
        ),
        Index("ix_assignments_candidate_status_opens", "candidate_user_id", "status", "opens_at"),
        Index("ix_assignments_institution_status_opens", "institution_id", "status", "opens_at"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    assessment_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.assessments.id", ondelete="CASCADE"),
        nullable=False,
    )
    candidate_user_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="CASCADE"),
        nullable=True,
    )
    institution_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.institutions.id", ondelete="CASCADE"),
        nullable=True,
    )
    opens_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    closes_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    attempt_limit: Mapped[int] = mapped_column(Integer, nullable=False, server_default="1")
    status: Mapped[str] = mapped_column(String(24), nullable=False, server_default="PUBLISHED")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
