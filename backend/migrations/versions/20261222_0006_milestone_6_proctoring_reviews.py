"""Milestone 6: consent, proctoring sessions/events, warnings, review cases, and appeals.

Revision ID: 0006_milestone_6
Revises: 0005_milestone_5
Create Date: 2026-12-22 17:15:00+05:30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0006_milestone_6"
down_revision: str | Sequence[str] | None = "0005_milestone_5"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "consent_records",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("notice_version", sa.String(length=32), nullable=False),
        sa.Column("purpose_code", sa.String(length=64), nullable=False),
        sa.Column(
            "capture_mode",
            sa.String(length=48),
            server_default="READINESS_AND_EVENTS_ONLY",
            nullable=False,
        ),
        sa.Column(
            "accepted_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("withdrawn_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "capture_mode IN ('READINESS_AND_EVENTS_ONLY', 'RECORDING_DISABLED_BY_DEFAULT')",
            name="ck_consent_records_capture_mode_valid",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["app.users.id"],
            name="fk_consent_records_user_id_users",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_consent_records"),
        schema="app",
    )

    op.create_table(
        "proctoring_sessions",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("attempt_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("camera_state", sa.String(length=32), nullable=False),
        sa.Column("microphone_state", sa.String(length=32), nullable=False),
        sa.Column(
            "browser_mode", sa.String(length=24), server_default="BROWSER_ONLY", nullable=False
        ),
        sa.Column("seb_version", sa.String(length=64), nullable=True),
        sa.Column(
            "started_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "browser_mode IN ('BROWSER_ONLY', 'SEB')",
            name="ck_proctoring_sessions_browser_mode_valid",
        ),
        sa.ForeignKeyConstraint(
            ["attempt_id"],
            ["app.exam_attempts.id"],
            name="fk_proctoring_sessions_attempt_id_exam_attempts",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_proctoring_sessions"),
        sa.UniqueConstraint("attempt_id", name="uq_proctoring_sessions_attempt_id"),
        schema="app",
    )

    op.create_table(
        "proctoring_events",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("attempt_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("event_type", sa.String(length=64), nullable=False),
        sa.Column("source", sa.String(length=24), nullable=False),
        sa.Column("confidence", sa.Float(), nullable=True),
        sa.Column("client_occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "server_received_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "metadata",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column("dedupe_key", sa.String(length=128), nullable=True),
        sa.CheckConstraint(
            "source IN ('BROWSER', 'SEB', 'CV_MODEL')",
            name="ck_proctoring_events_source_valid",
        ),
        sa.CheckConstraint(
            "confidence IS NULL OR (confidence >= 0.0 AND confidence <= 1.0)",
            name="ck_proctoring_events_confidence_range",
        ),
        sa.ForeignKeyConstraint(
            ["attempt_id"],
            ["app.exam_attempts.id"],
            name="fk_proctoring_events_attempt_id_exam_attempts",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_proctoring_events"),
        sa.UniqueConstraint("dedupe_key", name="uq_proctoring_events_dedupe_key"),
        schema="app",
    )
    op.create_index(
        "ix_proctoring_events_attempt_received",
        "proctoring_events",
        ["attempt_id", "server_received_at"],
        unique=False,
        schema="app",
    )

    op.create_table(
        "attempt_warnings",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("attempt_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("warning_number", sa.SmallInteger(), nullable=False),
        sa.Column("reason_code", sa.String(length=64), nullable=False),
        sa.Column("policy_version", sa.String(length=32), nullable=False),
        sa.Column(
            "issued_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("source_event_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.CheckConstraint("warning_number >= 1", name="ck_attempt_warnings_positive"),
        sa.ForeignKeyConstraint(
            ["attempt_id"],
            ["app.exam_attempts.id"],
            name="fk_attempt_warnings_attempt_id_exam_attempts",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["source_event_id"],
            ["app.proctoring_events.id"],
            name="fk_attempt_warnings_source_event_id",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_attempt_warnings"),
        schema="app",
    )

    op.create_table(
        "review_cases",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("attempt_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("status", sa.String(length=24), server_default="OPEN", nullable=False),
        sa.Column("priority", sa.String(length=16), server_default="MEDIUM", nullable=False),
        sa.Column("assigned_reviewer_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("decision", sa.String(length=32), nullable=True),
        sa.Column("decision_reason", sa.Text(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('OPEN', 'IN_REVIEW', 'CLOSED')",
            name="ck_review_cases_status_valid",
        ),
        sa.CheckConstraint(
            "priority IN ('LOW', 'MEDIUM', 'HIGH')",
            name="ck_review_cases_priority_valid",
        ),
        sa.CheckConstraint(
            "decision IS NULL OR decision IN ('CLEARED', 'CONFIRMED_VIOLATION', 'INCONCLUSIVE')",
            name="ck_review_cases_decision_valid",
        ),
        sa.ForeignKeyConstraint(
            ["attempt_id"],
            ["app.exam_attempts.id"],
            name="fk_review_cases_attempt_id_exam_attempts",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["assigned_reviewer_id"],
            ["app.users.id"],
            name="fk_review_cases_assigned_reviewer_id_users",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_review_cases"),
        sa.UniqueConstraint("attempt_id", name="uq_review_cases_attempt_id"),
        schema="app",
    )

    op.create_table(
        "candidate_appeals",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("attempt_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("candidate_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=24), server_default="OPEN", nullable=False),
        sa.Column("resolution", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('OPEN', 'UNDER_REVIEW', 'UPHELD', 'DISMISSED')",
            name="ck_candidate_appeals_status_valid",
        ),
        sa.ForeignKeyConstraint(
            ["attempt_id"],
            ["app.exam_attempts.id"],
            name="fk_candidate_appeals_attempt_id_exam_attempts",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["candidate_user_id"],
            ["app.users.id"],
            name="fk_candidate_appeals_candidate_user_id_users",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_candidate_appeals"),
        schema="app",
    )

    op.create_table(
        "evidence_objects",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("attempt_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("object_key", sa.String(length=512), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("content_type", sa.String(length=128), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("retention_until", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("size_bytes >= 0", name="ck_evidence_objects_size_non_negative"),
        sa.ForeignKeyConstraint(
            ["attempt_id"],
            ["app.exam_attempts.id"],
            name="fk_evidence_objects_attempt_id_exam_attempts",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_evidence_objects"),
        sa.UniqueConstraint("object_key", name="uq_evidence_objects_object_key"),
        schema="app",
    )


def downgrade() -> None:
    op.drop_table("evidence_objects", schema="app")
    op.drop_table("candidate_appeals", schema="app")
    op.drop_table("review_cases", schema="app")
    op.drop_table("attempt_warnings", schema="app")
    op.drop_index(
        "ix_proctoring_events_attempt_received",
        table_name="proctoring_events",
        schema="app",
    )
    op.drop_table("proctoring_events", schema="app")
    op.drop_table("proctoring_sessions", schema="app")
    op.drop_table("consent_records", schema="app")
