"""Create app.candidate_feedback table for post-session ratings and moderated reviews.

Revision ID: 0015_feedback_reviews
Revises: 0014_fix_email_tokens_ck
Create Date: 2026-12-27
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0015_feedback_reviews"
down_revision = "0014_fix_email_tokens_ck"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "candidate_feedback",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("app.users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("target_type", sa.String(length=16), nullable=False),
        sa.Column("target_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("overall_rating", sa.SmallInteger(), nullable=False),
        sa.Column("sub_rating_1", sa.SmallInteger(), nullable=True),
        sa.Column("sub_rating_2", sa.SmallInteger(), nullable=True),
        sa.Column("sub_rating_3", sa.SmallInteger(), nullable=True),
        sa.Column("comment", sa.String(length=500), nullable=True),
        sa.Column(
            "publish_permission",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        sa.Column(
            "display_name_mode",
            sa.String(length=16),
            nullable=False,
            server_default=sa.text("'VERIFIED'"),
        ),
        sa.Column("first_name_snapshot", sa.String(length=64), nullable=True),
        sa.Column(
            "moderation_status",
            sa.String(length=16),
            nullable=False,
            server_default=sa.text("'PENDING'"),
        ),
        sa.Column("moderation_reason", sa.String(length=32), nullable=True),
        sa.Column(
            "moderated_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("app.users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("moderated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint("target_type IN ('EXAM', 'INTERVIEW')", name="target_type_valid"),
        sa.CheckConstraint(
            "overall_rating >= 1 AND overall_rating <= 5", name="overall_rating_range"
        ),
        sa.CheckConstraint(
            "sub_rating_1 IS NULL OR (sub_rating_1 >= 1 AND sub_rating_1 <= 5)",
            name="sub_rating_1_range",
        ),
        sa.CheckConstraint(
            "sub_rating_2 IS NULL OR (sub_rating_2 >= 1 AND sub_rating_2 <= 5)",
            name="sub_rating_2_range",
        ),
        sa.CheckConstraint(
            "sub_rating_3 IS NULL OR (sub_rating_3 >= 1 AND sub_rating_3 <= 5)",
            name="sub_rating_3_range",
        ),
        sa.CheckConstraint(
            "display_name_mode IN ('FIRST_NAME', 'VERIFIED')",
            name="display_name_mode_valid",
        ),
        sa.CheckConstraint(
            "moderation_status IN ('PENDING', 'APPROVED', 'HIDDEN')",
            name="moderation_status_valid",
        ),
        sa.CheckConstraint(
            "moderation_reason IS NULL OR moderation_reason IN "
            "('ABUSE', 'SPAM', 'PERSONAL_INFO', 'IRRELEVANT')",
            name="moderation_reason_valid",
        ),
        sa.UniqueConstraint("target_type", "target_id", name="uq_candidate_feedback_target"),
        schema="app",
    )
    op.create_index(
        "ix_candidate_feedback_public",
        "candidate_feedback",
        ["moderation_status", "publish_permission", "created_at"],
        schema="app",
    )
    op.create_index(
        "ix_candidate_feedback_user",
        "candidate_feedback",
        ["user_id"],
        schema="app",
    )


def downgrade() -> None:
    op.drop_index("ix_candidate_feedback_user", table_name="candidate_feedback", schema="app")
    op.drop_index("ix_candidate_feedback_public", table_name="candidate_feedback", schema="app")
    op.drop_table("candidate_feedback", schema="app")
