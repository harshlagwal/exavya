"""Visitor and device fingerprint analytics model."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, Index, String, func
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, uuid_pk


class VisitorEvent(Base):
    """Stores FingerprintJS visitor IDs and portal visit telemetry."""

    __tablename__ = "visitor_events"
    __table_args__ = (
        Index("ix_visitor_events_created_at", "created_at"),
        Index("ix_visitor_events_visitor_id", "visitor_id"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    visitor_id: Mapped[str] = mapped_column(String(128), nullable=False)
    user_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    role_scope: Mapped[str] = mapped_column(String(32), nullable=False, server_default="PUBLIC")
    path: Mapped[str] = mapped_column(String(255), nullable=False)
    browser_summary: Mapped[str | None] = mapped_column(String(256), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
