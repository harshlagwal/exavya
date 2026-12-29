"""Milestone 4: question bank, immutable versions, answer keys, assessments, and assignments.

Revision ID: 0004_milestone_4
Revises: 0003_milestone_3
Create Date: 2026-12-22 16:55:00+05:30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0004_milestone_4"
down_revision: str | Sequence[str] | None = "0003_milestone_3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "question_banks",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("subject_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("status", sa.String(length=24), server_default="ACTIVE", nullable=False),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True),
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
            "status IN ('DRAFT', 'ACTIVE', 'ARCHIVED')",
            name="ck_question_banks_status_valid",
        ),
        sa.ForeignKeyConstraint(
            ["subject_id"],
            ["app.subjects.id"],
            name="fk_question_banks_subject_id_subjects",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["app.users.id"],
            name="fk_question_banks_created_by_users",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_question_banks"),
        schema="app",
    )

    op.create_table(
        "questions",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("question_bank_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("current_version_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("status", sa.String(length=24), server_default="DRAFT", nullable=False),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True),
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
            "status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')",
            name="ck_questions_status_valid",
        ),
        sa.ForeignKeyConstraint(
            ["question_bank_id"],
            ["app.question_banks.id"],
            name="fk_questions_question_bank_id_question_banks",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["app.users.id"],
            name="fk_questions_created_by_users",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_questions"),
        schema="app",
    )

    op.create_table(
        "question_versions",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("question_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("version_no", sa.Integer(), nullable=False),
        sa.Column(
            "question_type",
            sa.String(length=32),
            server_default="SINGLE_CHOICE_MCQ",
            nullable=False,
        ),
        sa.Column("stem_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("explanation_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("difficulty", sa.String(length=16), server_default="MEDIUM", nullable=False),
        sa.Column("is_published", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "question_type IN ('SINGLE_CHOICE_MCQ')",
            name="ck_question_versions_question_type_valid",
        ),
        sa.CheckConstraint(
            "difficulty IN ('EASY', 'MEDIUM', 'HARD')",
            name="ck_question_versions_difficulty_valid",
        ),
        sa.CheckConstraint("version_no >= 1", name="ck_question_versions_version_no_positive"),
        sa.ForeignKeyConstraint(
            ["question_id"],
            ["app.questions.id"],
            name="fk_question_versions_question_id_questions",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_question_versions"),
        sa.UniqueConstraint("question_id", "version_no", name="uq_question_version_no"),
        schema="app",
    )

    op.create_table(
        "question_options",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("question_version_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("option_key", sa.String(length=16), nullable=False),
        sa.Column("content_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("display_order", sa.SmallInteger(), nullable=False),
        sa.ForeignKeyConstraint(
            ["question_version_id"],
            ["app.question_versions.id"],
            name="fk_question_options_question_version_id_question_versions",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_question_options"),
        sa.UniqueConstraint("question_version_id", "option_key", name="uq_version_option_key"),
        schema="app",
    )

    op.create_table(
        "question_answer_keys",
        sa.Column("question_version_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("correct_option_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("marks", sa.Float(), server_default="1.0", nullable=False),
        sa.Column("negative_marks", sa.Float(), server_default="0.0", nullable=False),
        sa.CheckConstraint("marks > 0", name="ck_question_answer_keys_marks_positive"),
        sa.CheckConstraint(
            "negative_marks >= 0",
            name="ck_question_answer_keys_negative_marks_non_negative",
        ),
        sa.ForeignKeyConstraint(
            ["question_version_id"],
            ["app.question_versions.id"],
            name="fk_q_answer_keys_version_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["correct_option_id"],
            ["app.question_options.id"],
            name="fk_q_answer_keys_correct_option_id",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("question_version_id", name="pk_question_answer_keys"),
        schema="private",
    )

    op.create_table(
        "assessments",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("subject_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("duration_seconds", sa.Integer(), server_default="1200", nullable=False),
        sa.Column("question_count", sa.Integer(), server_default="20", nullable=False),
        sa.Column("pass_mark", sa.Float(), server_default="0.0", nullable=False),
        sa.Column("status", sa.String(length=24), server_default="DRAFT", nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True),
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
        sa.CheckConstraint("duration_seconds > 0", name="ck_assessments_duration_positive"),
        sa.CheckConstraint("question_count > 0", name="ck_assessments_question_count_positive"),
        sa.CheckConstraint("pass_mark >= 0", name="ck_assessments_pass_mark_non_negative"),
        sa.CheckConstraint(
            "status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')",
            name="ck_assessments_status_valid",
        ),
        sa.ForeignKeyConstraint(
            ["subject_id"],
            ["app.subjects.id"],
            name="fk_assessments_subject_id_subjects",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["app.users.id"],
            name="fk_assessments_created_by_users",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_assessments"),
        schema="app",
    )

    op.create_table(
        "assessment_blueprints",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("assessment_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("question_bank_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("difficulty", sa.String(length=16), server_default="ANY", nullable=False),
        sa.Column("questions_to_draw", sa.Integer(), nullable=False),
        sa.Column("marks_per_question", sa.Float(), server_default="1.0", nullable=False),
        sa.CheckConstraint(
            "difficulty IN ('EASY', 'MEDIUM', 'HARD', 'ANY')",
            name="ck_assessment_blueprints_difficulty_valid",
        ),
        sa.CheckConstraint(
            "questions_to_draw > 0",
            name="ck_assessment_blueprints_questions_to_draw_positive",
        ),
        sa.CheckConstraint(
            "marks_per_question > 0",
            name="ck_assessment_blueprints_marks_per_question_positive",
        ),
        sa.ForeignKeyConstraint(
            ["assessment_id"],
            ["app.assessments.id"],
            name="fk_assessment_blueprints_assessment_id_assessments",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["question_bank_id"],
            ["app.question_banks.id"],
            name="fk_assessment_blueprints_question_bank_id_question_banks",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_assessment_blueprints"),
        schema="app",
    )

    op.create_table(
        "assessment_assignments",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("assessment_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("candidate_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("institution_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("opens_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("closes_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempt_limit", sa.Integer(), server_default="1", nullable=False),
        sa.Column("status", sa.String(length=24), server_default="PUBLISHED", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "closes_at > opens_at",
            name="ck_assessment_assignments_closes_after_opens",
        ),
        sa.CheckConstraint(
            "attempt_limit > 0",
            name="ck_assessment_assignments_attempt_limit_positive",
        ),
        sa.CheckConstraint(
            "status IN ('DRAFT', 'PUBLISHED', 'CLOSED')",
            name="ck_assessment_assignments_status_valid",
        ),
        sa.CheckConstraint(
            "candidate_user_id IS NOT NULL OR institution_id IS NOT NULL",
            name="ck_assessment_assignments_target_required",
        ),
        sa.ForeignKeyConstraint(
            ["assessment_id"],
            ["app.assessments.id"],
            name="fk_assessment_assignments_assessment_id_assessments",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["candidate_user_id"],
            ["app.users.id"],
            name="fk_assessment_assignments_candidate_user_id_users",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["institution_id"],
            ["app.institutions.id"],
            name="fk_assessment_assignments_institution_id_institutions",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_assessment_assignments"),
        schema="app",
    )
    op.create_index(
        "ix_assignments_candidate_status_opens",
        "assessment_assignments",
        ["candidate_user_id", "status", "opens_at"],
        unique=False,
        schema="app",
    )
    op.create_index(
        "ix_assignments_institution_status_opens",
        "assessment_assignments",
        ["institution_id", "status", "opens_at"],
        unique=False,
        schema="app",
    )


def downgrade() -> None:
    op.drop_index(
        "ix_assignments_institution_status_opens",
        table_name="assessment_assignments",
        schema="app",
    )
    op.drop_index(
        "ix_assignments_candidate_status_opens",
        table_name="assessment_assignments",
        schema="app",
    )
    op.drop_table("assessment_assignments", schema="app")
    op.drop_table("assessment_blueprints", schema="app")
    op.drop_table("assessments", schema="app")
    op.drop_table("question_answer_keys", schema="private")
    op.drop_table("question_options", schema="app")
    op.drop_table("question_versions", schema="app")
    op.drop_table("questions", schema="app")
    op.drop_table("question_banks", schema="app")
