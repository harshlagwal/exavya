"""Milestone 10: Extend app.evidence_objects for event-linked snapshot capture.

Revision ID: 0010_evidence_capture
Revises: 0009_milestone_9
Create Date: 2026-12-25 12:50:00+05:30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0010_evidence_capture"
down_revision: str | Sequence[str] | None = "0009_milestone_9"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "evidence_objects",
        sa.Column("event_id", postgresql.UUID(as_uuid=True), nullable=True),
        schema="app",
    )
    op.add_column(
        "evidence_objects",
        sa.Column("candidate_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        schema="app",
    )
    op.add_column(
        "evidence_objects",
        sa.Column(
            "evidence_type",
            sa.String(length=64),
            server_default="PHONE_DETECTION",
            nullable=False,
        ),
        schema="app",
    )
    op.add_column(
        "evidence_objects",
        sa.Column("width", sa.Integer(), nullable=True),
        schema="app",
    )
    op.add_column(
        "evidence_objects",
        sa.Column("height", sa.Integer(), nullable=True),
        schema="app",
    )
    op.add_column(
        "evidence_objects",
        sa.Column("confidence", sa.Float(), nullable=True),
        schema="app",
    )
    op.add_column(
        "evidence_objects",
        sa.Column(
            "camera_source",
            sa.String(length=32),
            server_default="LAPTOP",
            nullable=False,
        ),
        schema="app",
    )
    op.add_column(
        "evidence_objects",
        sa.Column("captured_at", sa.DateTime(timezone=True), nullable=True),
        schema="app",
    )
    op.add_column(
        "evidence_objects",
        sa.Column(
            "received_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        schema="app",
    )
    op.add_column(
        "evidence_objects",
        sa.Column(
            "storage_status",
            sa.String(length=24),
            server_default="AVAILABLE",
            nullable=False,
        ),
        schema="app",
    )
    op.add_column(
        "evidence_objects",
        sa.Column(
            "review_status",
            sa.String(length=24),
            server_default="PENDING",
            nullable=False,
        ),
        schema="app",
    )
    op.add_column(
        "evidence_objects",
        sa.Column("reviewer_id", postgresql.UUID(as_uuid=True), nullable=True),
        schema="app",
    )
    op.add_column(
        "evidence_objects",
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        schema="app",
    )

    op.create_foreign_key(
        "fk_evidence_objects_event",
        "evidence_objects",
        "proctoring_events",
        ["event_id"],
        ["id"],
        source_schema="app",
        referent_schema="app",
        ondelete="CASCADE",
    )
    op.create_foreign_key(
        "fk_evidence_objects_candidate",
        "evidence_objects",
        "users",
        ["candidate_user_id"],
        ["id"],
        source_schema="app",
        referent_schema="app",
        ondelete="CASCADE",
    )
    op.create_foreign_key(
        "fk_evidence_objects_reviewer",
        "evidence_objects",
        "users",
        ["reviewer_id"],
        ["id"],
        source_schema="app",
        referent_schema="app",
        ondelete="SET NULL",
    )

    op.create_check_constraint(
        "storage_status_valid",
        "evidence_objects",
        "storage_status IN ('AVAILABLE', 'FAILED', 'DELETED')",
        schema="app",
    )
    op.create_check_constraint(
        "review_status_valid",
        "evidence_objects",
        "review_status IN ('PENDING', 'CONFIRMED', 'DISMISSED', 'INCONCLUSIVE')",
        schema="app",
    )
    op.create_check_constraint(
        "camera_source_valid",
        "evidence_objects",
        "camera_source IN ('LAPTOP', 'PHONE_COMPANION', 'UNKNOWN')",
        schema="app",
    )
    op.create_unique_constraint(
        "uq_evidence_event_type",
        "evidence_objects",
        ["event_id", "evidence_type"],
        schema="app",
    )
    op.create_index(
        "ix_evidence_objects_attempt", "evidence_objects", ["attempt_id"], schema="app"
    )
    op.create_index("ix_evidence_objects_event", "evidence_objects", ["event_id"], schema="app")
    op.create_index(
        "ix_evidence_objects_candidate", "evidence_objects", ["candidate_user_id"], schema="app"
    )


def downgrade() -> None:
    op.drop_index("ix_evidence_objects_candidate", table_name="evidence_objects", schema="app")
    op.drop_index("ix_evidence_objects_event", table_name="evidence_objects", schema="app")
    op.drop_index("ix_evidence_objects_attempt", table_name="evidence_objects", schema="app")
    op.drop_constraint("uq_evidence_event_type", "evidence_objects", schema="app", type_="unique")
    op.drop_constraint("camera_source_valid", "evidence_objects", schema="app", type_="check")
    op.drop_constraint("review_status_valid", "evidence_objects", schema="app", type_="check")
    op.drop_constraint("storage_status_valid", "evidence_objects", schema="app", type_="check")
    op.drop_constraint(
        "fk_evidence_objects_reviewer", "evidence_objects", schema="app", type_="foreignkey"
    )
    op.drop_constraint(
        "fk_evidence_objects_candidate", "evidence_objects", schema="app", type_="foreignkey"
    )
    op.drop_constraint(
        "fk_evidence_objects_event", "evidence_objects", schema="app", type_="foreignkey"
    )
    for col in (
        "reviewed_at",
        "reviewer_id",
        "review_status",
        "storage_status",
        "received_at",
        "captured_at",
        "camera_source",
        "confidence",
        "height",
        "width",
        "evidence_type",
        "candidate_user_id",
        "event_id",
    ):
        op.drop_column("evidence_objects", col, schema="app")
