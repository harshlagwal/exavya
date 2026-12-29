"""Milestone 11: Add app.candidate_examination_reports for Phase 4 PDF reports.

Revision ID: 0011_candidate_reports
Revises: 0010_evidence_capture
Create Date: 2026-12-25 13:55:00+05:30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0011_candidate_reports"
down_revision: str | Sequence[str] | None = "0010_evidence_capture"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "candidate_examination_reports",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("attempt_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("candidate_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("report_version", sa.SmallInteger(), nullable=False),
        sa.Column(
            "report_status",
            sa.String(length=32),
            server_default="DRAFT",
            nullable=False,
        ),
        sa.Column("pdf_object_key", sa.String(length=512), nullable=False),
        sa.Column("pdf_sha256", sa.String(length=64), nullable=False),
        sa.Column("pdf_size_bytes", sa.BigInteger(), nullable=False),
        sa.Column(
            "selected_evidence_ids",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default="[]",
            nullable=False,
        ),
        sa.Column("release_status_snapshot", sa.String(length=24), nullable=True),
        sa.Column("review_decision_snapshot", sa.String(length=32), nullable=True),
        sa.Column("staff_explanation_snapshot", sa.Text(), nullable=True),
        sa.Column("publication_reason", sa.Text(), nullable=True),
        sa.Column("revocation_reason", sa.Text(), nullable=True),
        sa.Column("generated_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "generated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("published_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("superseded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("retention_until", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "report_status IN ('DRAFT', 'READY_FOR_PUBLICATION', "
            "'PUBLISHED', 'SUPERSEDED', 'REVOKED')",
            name="report_status_valid",
        ),
        sa.CheckConstraint("report_version >= 1", name="report_version_positive"),
        sa.ForeignKeyConstraint(
            ["attempt_id"], ["app.exam_attempts.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["candidate_user_id"], ["app.users.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["generated_by"], ["app.users.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["published_by"], ["app.users.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["revoked_by"], ["app.users.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("attempt_id", "report_version", name="uq_report_attempt_version"),
        sa.UniqueConstraint("pdf_object_key"),
        schema="app",
    )
    op.create_index(
        "ix_candidate_reports_attempt",
        "candidate_examination_reports",
        ["attempt_id", "report_version"],
        unique=False,
        schema="app",
    )
    op.create_index(
        "ix_candidate_reports_candidate",
        "candidate_examination_reports",
        ["candidate_user_id", "report_status"],
        unique=False,
        schema="app",
    )


def downgrade() -> None:
    op.drop_index(
        "ix_candidate_reports_candidate",
        table_name="candidate_examination_reports",
        schema="app",
    )
    op.drop_index(
        "ix_candidate_reports_attempt",
        table_name="candidate_examination_reports",
        schema="app",
    )
    op.drop_table("candidate_examination_reports", schema="app")
