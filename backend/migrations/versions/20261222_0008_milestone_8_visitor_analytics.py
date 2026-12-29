"""Milestone 8: visitor_events table for FingerprintJS analytics.

Revision ID: 0008_milestone_8
Revises: 0007_milestone_7
Create Date: 2026-12-22 22:05:00+05:30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0008_milestone_8"
down_revision: str | Sequence[str] | None = "0007_milestone_7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "visitor_events",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("visitor_id", sa.String(length=128), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("role_scope", sa.String(length=32), server_default="PUBLIC", nullable=False),
        sa.Column("path", sa.String(length=255), nullable=False),
        sa.Column("browser_summary", sa.String(length=256), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["app.users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        schema="app",
    )
    op.create_index(
        "ix_visitor_events_created_at",
        "visitor_events",
        ["created_at"],
        schema="app",
    )
    op.create_index(
        "ix_visitor_events_visitor_id",
        "visitor_events",
        ["visitor_id"],
        schema="app",
    )


def downgrade() -> None:
    op.drop_index("ix_visitor_events_visitor_id", table_name="visitor_events", schema="app")
    op.drop_index("ix_visitor_events_created_at", table_name="visitor_events", schema="app")
    op.drop_table("visitor_events", schema="app")
