"""Consent, proctoring sessions/events, warnings, human review cases, and appeals."""

from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, uuid_pk


class ConsentRecord(Base):
    """Versioned notice and consent evidence."""

    __tablename__ = "consent_records"
    __table_args__ = (
        CheckConstraint(
            "capture_mode IN ('READINESS_AND_EVENTS_ONLY', 'RECORDING_DISABLED_BY_DEFAULT')",
            name="capture_mode_valid",
        ),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="CASCADE"),
        nullable=False,
    )
    notice_version: Mapped[str] = mapped_column(String(32), nullable=False)
    purpose_code: Mapped[str] = mapped_column(String(64), nullable=False)
    capture_mode: Mapped[str] = mapped_column(
        String(48), nullable=False, server_default="READINESS_AND_EVENTS_ONLY"
    )
    accepted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    withdrawn_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ProctoringSession(Base):
    """Device readiness and client mode metadata for an attempt."""

    __tablename__ = "proctoring_sessions"
    __table_args__ = (
        CheckConstraint("browser_mode IN ('BROWSER_ONLY', 'SEB')", name="browser_mode_valid"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    attempt_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.exam_attempts.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    camera_state: Mapped[str] = mapped_column(String(32), nullable=False)
    microphone_state: Mapped[str] = mapped_column(String(32), nullable=False)
    browser_mode: Mapped[str] = mapped_column(
        String(24), nullable=False, server_default="BROWSER_ONLY"
    )
    seb_version: Mapped[str | None] = mapped_column(String(64), nullable=True)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ProctoringEvent(Base):
    """Immutable proctoring event evidence with server receipt time."""

    __tablename__ = "proctoring_events"
    __table_args__ = (
        CheckConstraint("source IN ('BROWSER', 'SEB', 'CV_MODEL')", name="source_valid"),
        CheckConstraint(
            "confidence IS NULL OR (confidence >= 0.0 AND confidence <= 1.0)",
            name="confidence_range",
        ),
        Index("ix_proctoring_events_attempt_received", "attempt_id", "server_received_at"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    attempt_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.exam_attempts.id", ondelete="CASCADE"),
        nullable=False,
    )
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)
    source: Mapped[str] = mapped_column(String(24), nullable=False)
    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    client_occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    server_received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    metadata_json: Mapped[dict[str, Any]] = mapped_column(
        "metadata", JSONB, nullable=False, server_default="{}"
    )
    dedupe_key: Mapped[str | None] = mapped_column(String(128), nullable=True, unique=True)


class AttemptWarning(Base):
    """Server-issued warning record tied to a policy version."""

    __tablename__ = "attempt_warnings"
    __table_args__ = (
        CheckConstraint("warning_number >= 1", name="warning_number_positive"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    attempt_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.exam_attempts.id", ondelete="CASCADE"),
        nullable=False,
    )
    warning_number: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    reason_code: Mapped[str] = mapped_column(String(64), nullable=False)
    policy_version: Mapped[str] = mapped_column(String(32), nullable=False)
    issued_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    source_event_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.proctoring_events.id", ondelete="CASCADE"),
        nullable=False,
    )


class ReviewCase(Base):
    """Human review workflow for flagged or auto-submitted attempts."""

    __tablename__ = "review_cases"
    __table_args__ = (
        CheckConstraint("status IN ('OPEN', 'IN_REVIEW', 'CLOSED')", name="status_valid"),
        CheckConstraint("priority IN ('LOW', 'MEDIUM', 'HIGH')", name="priority_valid"),
        CheckConstraint(
            "decision IS NULL OR decision IN ('CLEARED', 'CONFIRMED_VIOLATION', 'INCONCLUSIVE')",
            name="decision_valid",
        ),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    attempt_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.exam_attempts.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    status: Mapped[str] = mapped_column(String(24), nullable=False, server_default="OPEN")
    priority: Mapped[str] = mapped_column(String(16), nullable=False, server_default="MEDIUM")
    assigned_reviewer_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    decision: Mapped[str | None] = mapped_column(String(32), nullable=True)
    decision_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class CandidateAppeal(Base):
    """Candidate appeal workflow for published reports and reviewed attempts."""

    __tablename__ = "candidate_appeals"
    __table_args__ = (
        CheckConstraint(
            "status IN ('OPEN', 'SUBMITTED', 'UNDER_REVIEW', "
            "'REQUEST_MORE_INFORMATION', 'RESOLVED', 'UPHELD', 'DISMISSED')",
            name="status_valid",
        ),
        CheckConstraint(
            "decision IS NULL OR decision IN "
            "('UPHELD', 'OVERTURNED', 'PARTIALLY_UPHELD', 'INCONCLUSIVE')",
            name="appeal_decision_valid",
        ),
        Index("ix_candidate_appeals_report", "report_id"),
        Index("ix_candidate_appeals_status", "status"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    attempt_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.exam_attempts.id", ondelete="CASCADE"),
        nullable=False,
    )
    candidate_user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="CASCADE"),
        nullable=False,
    )
    report_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.candidate_examination_reports.id", ondelete="SET NULL"),
        nullable=True,
    )
    report_version: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    appeal_category: Mapped[str] = mapped_column(
        String(64), nullable=False, server_default="OTHER"
    )
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    incident_references: Mapped[list[str]] = mapped_column(
        JSONB, nullable=False, server_default="[]"
    )
    status: Mapped[str] = mapped_column(String(32), nullable=False, server_default="SUBMITTED")
    resolution: Mapped[str | None] = mapped_column(Text, nullable=True)
    decision: Mapped[str | None] = mapped_column(String(32), nullable=True)
    decision_explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    supporting_reasoning: Mapped[str | None] = mapped_column(Text, nullable=True)
    info_request_prompt: Mapped[str | None] = mapped_column(Text, nullable=True)
    candidate_additional_info: Mapped[str | None] = mapped_column(Text, nullable=True)
    additional_info_requested_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    additional_info_provided_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    assigned_reviewer_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    resolved_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status_history: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, nullable=False, server_default="[]"
    )
    idempotency_key: Mapped[str | None] = mapped_column(String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class EvidenceObject(Base):
    """Metadata only for approved encrypted evidence in private object storage."""

    __tablename__ = "evidence_objects"
    __table_args__ = (
        CheckConstraint("size_bytes >= 0", name="size_non_negative"),
        CheckConstraint(
            "storage_status IN ('AVAILABLE', 'FAILED', 'DELETED')",
            name="storage_status_valid",
        ),
        CheckConstraint(
            "review_status IN ('PENDING', 'CONFIRMED', 'DISMISSED', 'INCONCLUSIVE')",
            name="review_status_valid",
        ),
        CheckConstraint(
            "camera_source IN ('LAPTOP', 'PHONE_COMPANION', 'UNKNOWN')",
            name="camera_source_valid",
        ),
        UniqueConstraint("event_id", "evidence_type", name="uq_evidence_event_type"),
        Index("ix_evidence_objects_attempt", "attempt_id"),
        Index("ix_evidence_objects_event", "event_id"),
        Index("ix_evidence_objects_candidate", "candidate_user_id"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    attempt_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.exam_attempts.id", ondelete="CASCADE"),
        nullable=False,
    )
    event_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.proctoring_events.id", ondelete="CASCADE"),
        nullable=True,
    )
    candidate_user_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="CASCADE"),
        nullable=True,
    )
    evidence_type: Mapped[str] = mapped_column(
        String(64), nullable=False, server_default="PHONE_DETECTION"
    )
    object_key: Mapped[str] = mapped_column(String(512), nullable=False, unique=True)
    sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    content_type: Mapped[str] = mapped_column(String(128), nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    width: Mapped[int | None] = mapped_column(Integer, nullable=True)
    height: Mapped[int | None] = mapped_column(Integer, nullable=True)
    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    camera_source: Mapped[str] = mapped_column(
        String(32), nullable=False, server_default="LAPTOP"
    )
    captured_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    storage_status: Mapped[str] = mapped_column(
        String(24), nullable=False, server_default="AVAILABLE"
    )
    review_status: Mapped[str] = mapped_column(
        String(24), nullable=False, server_default="PENDING"
    )
    reviewer_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    retention_until: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class CandidateExaminationReport(Base):
    """Versioned, immutable-on-publish candidate examination result & incident PDF report."""

    __tablename__ = "candidate_examination_reports"
    __table_args__ = (
        CheckConstraint(
            "report_status IN ('DRAFT', 'READY_FOR_PUBLICATION', "
            "'PUBLISHED', 'SUPERSEDED', 'REVOKED')",
            name="report_status_valid",
        ),
        CheckConstraint("report_version >= 1", name="report_version_positive"),
        UniqueConstraint("attempt_id", "report_version", name="uq_report_attempt_version"),
        Index("ix_candidate_reports_attempt", "attempt_id", "report_version"),
        Index("ix_candidate_reports_candidate", "candidate_user_id", "report_status"),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    attempt_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.exam_attempts.id", ondelete="CASCADE"),
        nullable=False,
    )
    candidate_user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="CASCADE"),
        nullable=False,
    )
    report_version: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    report_status: Mapped[str] = mapped_column(
        String(32), nullable=False, server_default="DRAFT"
    )
    pdf_object_key: Mapped[str] = mapped_column(String(512), nullable=False, unique=True)
    pdf_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    pdf_size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    selected_evidence_ids: Mapped[list[str]] = mapped_column(
        JSONB, nullable=False, server_default="[]"
    )
    release_status_snapshot: Mapped[str | None] = mapped_column(String(24), nullable=True)
    review_decision_snapshot: Mapped[str | None] = mapped_column(String(32), nullable=True)
    staff_explanation_snapshot: Mapped[str | None] = mapped_column(Text, nullable=True)
    publication_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    revocation_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    generated_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    generated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    published_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    superseded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    retention_until: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
