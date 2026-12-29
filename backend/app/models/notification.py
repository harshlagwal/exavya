"""Candidate notification model for live dashboard alerts and updates."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, String, Text, func
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, uuid_pk


class CandidateNotification(Base):
    """Persistent user notifications for assignments, results, reviews, and system alerts."""

    __tablename__ = "candidate_notifications"
    __table_args__ = (
        CheckConstraint(
            "category IN ('ASSIGNMENT', 'SYSTEM', 'REVIEW', 'RESULT')",
            name="category_valid",
        ),
        Index("ix_candidate_notifications_user_created", "user_id", "created_at"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="CASCADE"),
        nullable=False,
    )
    category: Mapped[str] = mapped_column(String(24), nullable=False, server_default="SYSTEM")
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    action_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
