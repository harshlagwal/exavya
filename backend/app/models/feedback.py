"""ORM model for post-exam and post-interview candidate feedback & public reviews."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    SmallInteger,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, uuid_pk


class CandidateFeedback(Base):
    """One optional feedback submission per submitted exam attempt or finished AI interview."""

    __tablename__ = "candidate_feedback"
    __table_args__ = (
        CheckConstraint("target_type IN ('EXAM', 'INTERVIEW')", name="target_type_valid"),
        CheckConstraint("overall_rating >= 1 AND overall_rating <= 5", name="overall_rating_range"),
        CheckConstraint(
            "sub_rating_1 IS NULL OR (sub_rating_1 >= 1 AND sub_rating_1 <= 5)",
            name="sub_rating_1_range",
        ),
        CheckConstraint(
            "sub_rating_2 IS NULL OR (sub_rating_2 >= 1 AND sub_rating_2 <= 5)",
            name="sub_rating_2_range",
        ),
        CheckConstraint(
            "sub_rating_3 IS NULL OR (sub_rating_3 >= 1 AND sub_rating_3 <= 5)",
            name="sub_rating_3_range",
        ),
        CheckConstraint(
            "display_name_mode IN ('FIRST_NAME', 'VERIFIED')",
            name="display_name_mode_valid",
        ),
        CheckConstraint(
            "moderation_status IN ('PENDING', 'APPROVED', 'HIDDEN')",
            name="moderation_status_valid",
        ),
        CheckConstraint(
            "moderation_reason IS NULL OR moderation_reason IN "
            "('ABUSE', 'SPAM', 'PERSONAL_INFO', 'IRRELEVANT')",
            name="moderation_reason_valid",
        ),
        UniqueConstraint("target_type", "target_id", name="uq_candidate_feedback_target"),
        Index(
            "ix_candidate_feedback_public",
            "moderation_status",
            "publish_permission",
            "created_at",
        ),
        Index("ix_candidate_feedback_user", "user_id"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="CASCADE"),
        nullable=False,
    )
    target_type: Mapped[str] = mapped_column(String(16), nullable=False)
    target_id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), nullable=False)
    overall_rating: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    sub_rating_1: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    sub_rating_2: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    sub_rating_3: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    comment: Mapped[str | None] = mapped_column(String(500), nullable=True)
    publish_permission: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default="false"
    )
    display_name_mode: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default="VERIFIED"
    )
    first_name_snapshot: Mapped[str | None] = mapped_column(String(64), nullable=True)
    moderation_status: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default="PENDING"
    )
    moderation_reason: Mapped[str | None] = mapped_column(String(32), nullable=True)
    moderated_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    moderated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )
