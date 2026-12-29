"""Milestone 12: Extend app.candidate_appeals for Phase 5 Appeal Management.

Revision ID: 0012_appeals_phase5
Revises: 0011_candidate_reports
Create Date: 2026-12-25 14:15:00+05:30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0012_appeals_phase5"
down_revision: str | Sequence[str] | None = "0011_candidate_reports"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE app.candidate_appeals "
        "DROP CONSTRAINT IF EXISTS ck_candidate_appeals_status_valid; "
        "ALTER TABLE app.candidate_appeals DROP CONSTRAINT IF EXISTS status_valid; "
        "ALTER TABLE app.candidate_appeals "
        "DROP CONSTRAINT IF EXISTS candidate_appeals_status_check;"
    )
    op.alter_column(
        "candidate_appeals",
        "status",
        existing_type=sa.String(length=24),
        type_=sa.String(length=32),
        existing_nullable=False,
        schema="app",
    )
    op.add_column(
        "candidate_appeals",
        sa.Column("report_id", postgresql.UUID(as_uuid=True), nullable=True),
        schema="app",
    )
    op.add_column(
        "candidate_appeals",
        sa.Column("report_version", sa.SmallInteger(), nullable=True),
        schema="app",
    )
    op.add_column(
        "candidate_appeals",
        sa.Column(
            "appeal_category",
            sa.String(length=64),
            server_default="OTHER",
            nullable=False,
        ),
        schema="app",
    )
    op.add_column(
        "candidate_appeals",
        sa.Column(
            "incident_references",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default="[]",
            nullable=False,
        ),
        schema="app",
    )
    op.add_column(
        "candidate_appeals",
        sa.Column("decision", sa.String(length=32), nullable=True),
        schema="app",
    )
    op.add_column(
        "candidate_appeals",
        sa.Column("decision_explanation", sa.Text(), nullable=True),
        schema="app",
    )
    op.add_column(
        "candidate_appeals",
        sa.Column("supporting_reasoning", sa.Text(), nullable=True),
        schema="app",
    )
    op.add_column(
        "candidate_appeals",
        sa.Column("info_request_prompt", sa.Text(), nullable=True),
        schema="app",
    )
    op.add_column(
        "candidate_appeals",
        sa.Column("candidate_additional_info", sa.Text(), nullable=True),
        schema="app",
    )
    op.add_column(
        "candidate_appeals",
        sa.Column("additional_info_requested_at", sa.DateTime(timezone=True), nullable=True),
        schema="app",
    )
    op.add_column(
        "candidate_appeals",
        sa.Column("additional_info_provided_at", sa.DateTime(timezone=True), nullable=True),
        schema="app",
    )
    op.add_column(
        "candidate_appeals",
        sa.Column("assigned_reviewer_id", postgresql.UUID(as_uuid=True), nullable=True),
        schema="app",
    )
    op.add_column(
        "candidate_appeals",
        sa.Column("resolved_by", postgresql.UUID(as_uuid=True), nullable=True),
        schema="app",
    )
    op.add_column(
        "candidate_appeals",
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        schema="app",
    )
    op.add_column(
        "candidate_appeals",
        sa.Column(
            "status_history",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default="[]",
            nullable=False,
        ),
        schema="app",
    )
    op.add_column(
        "candidate_appeals",
        sa.Column("idempotency_key", sa.String(length=128), nullable=True),
        schema="app",
    )
    op.create_foreign_key(
        "fk_candidate_appeals_report_id",
        "candidate_appeals",
        "candidate_examination_reports",
        ["report_id"],
        ["id"],
        source_schema="app",
        referent_schema="app",
        ondelete="SET NULL",
    )
    op.create_foreign_key(
        "fk_candidate_appeals_assigned_reviewer",
        "candidate_appeals",
        "users",
        ["assigned_reviewer_id"],
        ["id"],
        source_schema="app",
        referent_schema="app",
        ondelete="SET NULL",
    )
    op.create_foreign_key(
        "fk_candidate_appeals_resolved_by",
        "candidate_appeals",
        "users",
        ["resolved_by"],
        ["id"],
        source_schema="app",
        referent_schema="app",
        ondelete="SET NULL",
    )
    op.create_check_constraint(
        "status_valid",
        "candidate_appeals",
        "status IN ('OPEN', 'SUBMITTED', 'UNDER_REVIEW', "
        "'REQUEST_MORE_INFORMATION', 'RESOLVED', 'UPHELD', 'DISMISSED')",
        schema="app",
    )
    op.create_check_constraint(
        "appeal_decision_valid",
        "candidate_appeals",
        "decision IS NULL OR decision IN "
        "('UPHELD', 'OVERTURNED', 'PARTIALLY_UPHELD', 'INCONCLUSIVE')",
        schema="app",
    )
    op.create_index(
        "ix_candidate_appeals_report",
        "candidate_appeals",
        ["report_id"],
        unique=False,
        schema="app",
    )
    op.create_index(
        "ix_candidate_appeals_status",
        "candidate_appeals",
        ["status"],
        unique=False,
        schema="app",
    )


def downgrade() -> None:
    op.drop_index("ix_candidate_appeals_status", table_name="candidate_appeals", schema="app")
    op.drop_index("ix_candidate_appeals_report", table_name="candidate_appeals", schema="app")
    op.drop_constraint("appeal_decision_valid", "candidate_appeals", schema="app", type_="check")
    op.execute(
        "ALTER TABLE app.candidate_appeals "
        "DROP CONSTRAINT IF EXISTS ck_candidate_appeals_status_valid; "
        "ALTER TABLE app.candidate_appeals DROP CONSTRAINT IF EXISTS status_valid; "
        "ALTER TABLE app.candidate_appeals "
        "DROP CONSTRAINT IF EXISTS candidate_appeals_status_check;"
    )
    op.drop_constraint(
        "fk_candidate_appeals_resolved_by", "candidate_appeals", schema="app", type_="foreignkey"
    )
    op.drop_constraint(
        "fk_candidate_appeals_assigned_reviewer",
        "candidate_appeals",
        schema="app",
        type_="foreignkey",
    )
    op.drop_constraint(
        "fk_candidate_appeals_report_id", "candidate_appeals", schema="app", type_="foreignkey"
    )
    for col in (
        "idempotency_key",
        "status_history",
        "resolved_at",
        "resolved_by",
        "assigned_reviewer_id",
        "additional_info_provided_at",
        "additional_info_requested_at",
        "candidate_additional_info",
        "info_request_prompt",
        "supporting_reasoning",
        "decision_explanation",
        "decision",
        "incident_references",
        "appeal_category",
        "report_version",
        "report_id",
    ):
        op.drop_column("candidate_appeals", col, schema="app")
    op.create_check_constraint(
        "status_valid",
        "candidate_appeals",
        "status IN ('OPEN', 'UNDER_REVIEW', 'UPHELD', 'DISMISSED')",
        schema="app",
    )
