"""Milestone 9: AI Interview tables (interviews, questions, answers, evaluations).

Revision ID: 0009_milestone_9
Revises: 0008_milestone_8
Create Date: 2026-12-24 18:22:00+05:30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0009_milestone_9"
down_revision: str | Sequence[str] | None = "0008_milestone_8"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "interviews",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("discipline", sa.String(length=64), server_default="General", nullable=False),
        sa.Column("role_title", sa.String(length=120), nullable=True),
        sa.Column("language", sa.String(length=16), server_default="en-IN", nullable=False),
        sa.Column("resume_filename", sa.String(length=255), nullable=True),
        sa.Column("resume_summary_encrypted", sa.Text(), nullable=True),
        sa.Column("consent_accepted", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("status", sa.String(length=24), server_default="CREATED", nullable=False),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("ai_score", sa.Float(), nullable=True),
        sa.Column("score_confidence", sa.Float(), nullable=True),
        sa.Column("ai_report_encrypted", sa.Text(), nullable=True),
        sa.Column("final_score", sa.Float(), nullable=True),
        sa.Column("staff_decision", sa.String(length=24), nullable=True),
        sa.Column("staff_feedback", sa.Text(), nullable=True),
        sa.Column("published_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('CREATED', 'RESUME_PROCESSING', 'READY', 'IN_PROGRESS', "
            "'PROCESSING', 'AI_REVIEW_READY', 'STAFF_REVIEW', 'PUBLISHED', "
            "'FAILED', 'CANCELLED')",
            name="interview_status_valid",
        ),
        sa.CheckConstraint("language IN ('en-IN', 'hi-IN')", name="interview_language_valid"),
        sa.CheckConstraint(
            "staff_decision IS NULL OR staff_decision IN ('ACCEPTED', 'REJECTED', 'HOLD')",
            name="interview_staff_decision_valid",
        ),
        sa.ForeignKeyConstraint(["user_id"], ["app.users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["published_by"], ["app.users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        schema="app",
    )
    op.create_index(
        "ix_interviews_user_created",
        "interviews",
        ["user_id", "created_at"],
        schema="app",
    )
    op.create_index(
        "ix_interviews_status_created",
        "interviews",
        ["status", "created_at"],
        schema="app",
    )

    op.create_table(
        "interview_questions",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("interview_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("sequence_number", sa.Integer(), nullable=False),
        sa.Column("difficulty_level", sa.String(length=24), server_default="basic", nullable=False),
        sa.Column("question_text", sa.Text(), nullable=False),
        sa.Column("audio_key", sa.String(length=128), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "difficulty_level IN ('basic', 'intermediate', 'role-relevant')",
            name="interview_question_difficulty_valid",
        ),
        sa.ForeignKeyConstraint(["interview_id"], ["app.interviews.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        schema="app",
    )
    op.create_index(
        "ix_interview_questions_interview_seq",
        "interview_questions",
        ["interview_id", "sequence_number"],
        schema="app",
    )

    op.create_table(
        "interview_answers",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("question_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("transcript_encrypted", sa.Text(), nullable=False),
        sa.Column("duration_sec", sa.Float(), server_default="0", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["question_id"],
            ["app.interview_questions.id"],
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        schema="app",
    )
    op.create_index(
        "ix_interview_answers_question_id",
        "interview_answers",
        ["question_id"],
        unique=True,
        schema="app",
    )

    op.create_table(
        "interview_evaluations",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("interview_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("evaluator_type", sa.String(length=16), nullable=False),
        sa.Column("evaluator_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("evaluation_version", sa.Integer(), server_default="1", nullable=False),
        sa.Column("score", sa.Float(), nullable=False),
        sa.Column("feedback_encrypted", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("evaluator_type IN ('AI', 'STAFF')", name="interview_evaluator_valid"),
        sa.ForeignKeyConstraint(["interview_id"], ["app.interviews.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["evaluator_id"], ["app.users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        schema="app",
    )
    op.create_index(
        "ix_interview_evaluations_interview_id",
        "interview_evaluations",
        ["interview_id"],
        schema="app",
    )


def downgrade() -> None:
    op.drop_index(
        "ix_interview_evaluations_interview_id",
        table_name="interview_evaluations",
        schema="app",
    )
    op.drop_table("interview_evaluations", schema="app")
    op.drop_index("ix_interview_answers_question_id", table_name="interview_answers", schema="app")
    op.drop_table("interview_answers", schema="app")
    op.drop_index(
        "ix_interview_questions_interview_seq",
        table_name="interview_questions",
        schema="app",
    )
    op.drop_table("interview_questions", schema="app")
    op.drop_index("ix_interviews_status_created", table_name="interviews", schema="app")
    op.drop_index("ix_interviews_user_created", table_name="interviews", schema="app")
    op.drop_table("interviews", schema="app")
