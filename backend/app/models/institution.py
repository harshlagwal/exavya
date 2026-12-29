"""Institution directory model."""

from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, uuid_pk


class Institution(Base, TimestampMixin):
    """Canonical searchable higher-education institution directory."""

    __tablename__ = "institutions"
    __table_args__ = (
        CheckConstraint(
            "status IN ('ACTIVE', 'PENDING_VERIFICATION', 'INACTIVE')",
            name="status_valid",
        ),
        Index("ix_institutions_state_status", "state_code", "status"),
        Index(
            "ix_institutions_normalised_name_trgm",
            "normalised_name",
            postgresql_using="gin",
            postgresql_ops={"normalised_name": "gin_trgm_ops"},
        ),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    canonical_name: Mapped[str] = mapped_column(String(300), nullable=False)
    normalised_name: Mapped[str] = mapped_column(String(300), nullable=False)
    institution_type: Mapped[str] = mapped_column(String(64), nullable=False)
    state_code: Mapped[str] = mapped_column(String(16), nullable=False)
    district: Mapped[str | None] = mapped_column(String(120), nullable=True)
    status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        server_default="ACTIVE",
    )
    last_verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class InstitutionAlias(Base):
    """Alternative names, abbreviations, and spelling variants for an institution."""

    __tablename__ = "institution_aliases"
    __table_args__ = (
        Index("ix_institution_aliases_institution_id", "institution_id"),
        Index(
            "ix_institution_aliases_normalised_trgm",
            "alias_normalised",
            postgresql_using="gin",
            postgresql_ops={"alias_normalised": "gin_trgm_ops"},
        ),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    institution_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.institutions.id", ondelete="CASCADE"),
        nullable=False,
    )
    alias_normalised: Mapped[str] = mapped_column(String(300), nullable=False)
    source: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class InstitutionImportBatch(Base):
    """Reproducible import batch metadata for AISHE/UGC/AICTE datasets."""

    __tablename__ = "institution_import_batches"
    __table_args__ = (
        CheckConstraint(
            "status IN ('RUNNING', 'COMPLETED', 'FAILED')",
            name="status_valid",
        ),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    source_code: Mapped[str] = mapped_column(String(32), nullable=False)
    file_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, server_default="RUNNING")
    records_seen: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    records_created: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    records_updated: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    records_rejected: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    created_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="SET NULL"),
        nullable=True,
    )


class InstitutionSourceRecord(Base):
    """Raw source record provenance preserved separately from canonical institutions."""

    __tablename__ = "institution_source_records"
    __table_args__ = (
        UniqueConstraint("source_code", "source_record_id", name="uq_source_code_record_id"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    institution_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.institutions.id", ondelete="SET NULL"),
        nullable=True,
    )
    source_code: Mapped[str] = mapped_column(String(32), nullable=False)
    source_record_id: Mapped[str] = mapped_column(String(128), nullable=False)
    raw_name: Mapped[str] = mapped_column(String(300), nullable=False)
    raw_payload: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, server_default="{}"
    )
    source_updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    import_batch_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.institution_import_batches.id", ondelete="CASCADE"),
        nullable=False,
    )


class InstitutionReviewRequest(Base):
    """Candidate's 'Other / Not listed' institution verification request."""

    __tablename__ = "institution_review_requests"
    __table_args__ = (
        CheckConstraint(
            "status IN ('PENDING', 'APPROVED', 'REJECTED')",
            name="status_valid",
        ),
        Index("ix_inst_review_requests_status", "status"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    candidate_user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="CASCADE"),
        nullable=False,
    )
    submitted_name: Mapped[str] = mapped_column(String(300), nullable=False)
    state_code: Mapped[str] = mapped_column(String(16), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False, server_default="PENDING")
    reviewed_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
