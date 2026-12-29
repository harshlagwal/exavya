"""Milestone 5: exam_attempts, attempt_questions, option order, answers, and results.

Revision ID: 0005_milestone_5
Revises: 0004_milestone_4
Create Date: 2026-12-22 17:05:00+05:30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0005_milestone_5"
down_revision: str | Sequence[str] | None = "0004_milestone_4"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "exam_attempts",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("assignment_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("candidate_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("status", sa.String(length=24), server_default="IN_PROGRESS", nullable=False),
        sa.Column(
            "started_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("submission_reason", sa.String(length=64), nullable=True),
        sa.Column("policy_version", sa.String(length=32), server_default="v1", nullable=False),
        sa.Column("warning_count", sa.SmallInteger(), server_default="0", nullable=False),
        sa.Column("idempotency_key", sa.String(length=128), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('CREATED', 'IN_PROGRESS', 'SUBMITTED', 'TIMED_OUT', "
            "'AUTO_SUBMITTED', 'GRADED', 'UNDER_REVIEW', 'FINAL')",
            name="ck_exam_attempts_status_valid",
        ),
        sa.CheckConstraint("warning_count >= 0", name="ck_exam_attempts_warning_count_non_neg"),
        sa.CheckConstraint("expires_at > started_at", name="ck_exam_attempts_expires_after_start"),
        sa.ForeignKeyConstraint(
            ["assignment_id"],
            ["app.assessment_assignments.id"],
            name="fk_exam_attempts_assignment_id_assessment_assignments",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["candidate_user_id"],
            ["app.users.id"],
            name="fk_exam_attempts_candidate_user_id_users",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_exam_attempts"),
        sa.UniqueConstraint(
            "assignment_id",
            "candidate_user_id",
            "idempotency_key",
            name="uq_attempt_idempotency",
        ),
        schema="app",
    )
    op.create_index(
        "uq_active_attempt_per_assignment",
        "exam_attempts",
        ["assignment_id", "candidate_user_id"],
        unique=True,
        schema="app",
        postgresql_where=sa.text("status IN ('CREATED', 'IN_PROGRESS')"),
    )
    op.create_index(
        "ix_exam_attempts_candidate_started",
        "exam_attempts",
        ["candidate_user_id", "started_at"],
        unique=False,
        schema="app",
    )
    op.create_index(
        "ix_exam_attempts_assignment_status",
        "exam_attempts",
        ["assignment_id", "status"],
        unique=False,
        schema="app",
    )

    op.create_table(
        "attempt_questions",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("attempt_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("question_version_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("position", sa.SmallInteger(), nullable=False),
        sa.Column("marks_snapshot", sa.Float(), server_default="1.0", nullable=False),
        sa.CheckConstraint("position >= 1", name="ck_attempt_questions_position_positive"),
        sa.CheckConstraint("marks_snapshot > 0", name="ck_attempt_questions_marks_positive"),
        sa.ForeignKeyConstraint(
            ["attempt_id"],
            ["app.exam_attempts.id"],
            name="fk_attempt_questions_attempt_id_exam_attempts",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["question_version_id"],
            ["app.question_versions.id"],
            name="fk_attempt_questions_question_version_id_question_versions",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_attempt_questions"),
        sa.UniqueConstraint("attempt_id", "position", name="uq_attempt_question_position"),
        schema="app",
    )

    op.create_table(
        "attempt_question_option_order",
        sa.Column("attempt_question_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("option_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("display_position", sa.SmallInteger(), nullable=False),
        sa.CheckConstraint(
            "display_position >= 1",
            name="ck_attempt_question_option_order_display_position_positive",
        ),
        sa.ForeignKeyConstraint(
            ["attempt_question_id"],
            ["app.attempt_questions.id"],
            name="fk_attempt_q_opt_order_attempt_q_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["option_id"],
            ["app.question_options.id"],
            name="fk_attempt_q_opt_order_option_id",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("attempt_question_id", "option_id", name="pk_attempt_q_opt_order"),
        sa.UniqueConstraint(
            "attempt_question_id", "display_position", name="uq_attempt_q_option_pos"
        ),
        schema="app",
    )

    op.create_table(
        "attempt_answers",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("attempt_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("attempt_question_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("selected_option_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("revision_no", sa.Integer(), server_default="1", nullable=False),
        sa.Column(
            "saved_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("revision_no >= 1", name="ck_attempt_answers_revision_positive"),
        sa.ForeignKeyConstraint(
            ["attempt_id"],
            ["app.exam_attempts.id"],
            name="fk_attempt_answers_attempt_id_exam_attempts",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["attempt_question_id"],
            ["app.attempt_questions.id"],
            name="fk_attempt_answers_attempt_question_id_attempt_questions",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["selected_option_id"],
            ["app.question_options.id"],
            name="fk_attempt_answers_selected_option_id_question_options",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_attempt_answers"),
        sa.UniqueConstraint("attempt_id", "attempt_question_id", name="uq_attempt_answer_question"),
        schema="app",
    )

    op.create_table(
        "attempt_results",
        sa.Column("attempt_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("score", sa.Float(), nullable=False),
        sa.Column("max_score", sa.Float(), nullable=False),
        sa.Column("correct_count", sa.Integer(), nullable=False),
        sa.Column("incorrect_count", sa.Integer(), nullable=False),
        sa.Column("unanswered_count", sa.Integer(), nullable=False),
        sa.Column(
            "graded_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "release_status", sa.String(length=24), server_default="RELEASED", nullable=False
        ),
        sa.CheckConstraint(
            "release_status IN ('PENDING_RELEASE', 'RELEASED', 'WITHHELD')",
            name="ck_attempt_results_release_status_valid",
        ),
        sa.ForeignKeyConstraint(
            ["attempt_id"],
            ["app.exam_attempts.id"],
            name="fk_attempt_results_attempt_id_exam_attempts",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("attempt_id", name="pk_attempt_results"),
        schema="app",
    )


def downgrade() -> None:
    op.drop_table("attempt_results", schema="app")
    op.drop_table("attempt_answers", schema="app")
    op.drop_table("attempt_question_option_order", schema="app")
    op.drop_table("attempt_questions", schema="app")
    op.drop_index("ix_exam_attempts_assignment_status", table_name="exam_attempts", schema="app")
    op.drop_index("ix_exam_attempts_candidate_started", table_name="exam_attempts", schema="app")
    op.drop_index("uq_active_attempt_per_assignment", table_name="exam_attempts", schema="app")
    op.drop_table("exam_attempts", schema="app")
