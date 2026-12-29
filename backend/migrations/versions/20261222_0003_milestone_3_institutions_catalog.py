"""Milestone 3: institution aliases, import batches, source records, and review requests.

Revision ID: 0003_milestone_3
Revises: 0002_milestone_2
Create Date: 2026-12-22 16:50:00+05:30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0003_milestone_3"
down_revision: str | Sequence[str] | None = "0002_milestone_2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "institution_aliases",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("institution_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("alias_normalised", sa.String(length=300), nullable=False),
        sa.Column("source", sa.String(length=64), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["institution_id"],
            ["app.institutions.id"],
            name="fk_institution_aliases_institution_id_institutions",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_institution_aliases"),
        schema="app",
    )
    op.create_index(
        "ix_institution_aliases_institution_id",
        "institution_aliases",
        ["institution_id"],
        unique=False,
        schema="app",
    )
    op.create_index(
        "ix_institution_aliases_normalised_trgm",
        "institution_aliases",
        ["alias_normalised"],
        unique=False,
        schema="app",
        postgresql_using="gin",
        postgresql_ops={"alias_normalised": "gin_trgm_ops"},
    )

    op.create_table(
        "institution_import_batches",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("source_code", sa.String(length=32), nullable=False),
        sa.Column("file_hash", sa.String(length=128), nullable=False),
        sa.Column(
            "started_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(length=24), server_default="RUNNING", nullable=False),
        sa.Column("records_seen", sa.Integer(), server_default="0", nullable=False),
        sa.Column("records_created", sa.Integer(), server_default="0", nullable=False),
        sa.Column("records_updated", sa.Integer(), server_default="0", nullable=False),
        sa.Column("records_rejected", sa.Integer(), server_default="0", nullable=False),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.CheckConstraint(
            "status IN ('RUNNING', 'COMPLETED', 'FAILED')",
            name="ck_institution_import_batches_status_valid",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["app.users.id"],
            name="fk_institution_import_batches_created_by_users",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_institution_import_batches"),
        schema="app",
    )

    op.create_table(
        "institution_source_records",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("institution_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("source_code", sa.String(length=32), nullable=False),
        sa.Column("source_record_id", sa.String(length=128), nullable=False),
        sa.Column("raw_name", sa.String(length=300), nullable=False),
        sa.Column(
            "raw_payload",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column("source_updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("import_batch_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["import_batch_id"],
            ["app.institution_import_batches.id"],
            name="fk_inst_src_records_batch_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["institution_id"],
            ["app.institutions.id"],
            name="fk_inst_src_records_institution_id",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_institution_source_records"),
        sa.UniqueConstraint("source_code", "source_record_id", name="uq_source_code_record_id"),
        schema="app",
    )

    op.create_table(
        "institution_review_requests",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("candidate_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("submitted_name", sa.String(length=300), nullable=False),
        sa.Column("state_code", sa.String(length=16), nullable=False),
        sa.Column("status", sa.String(length=24), server_default="PENDING", nullable=False),
        sa.Column("reviewed_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('PENDING', 'APPROVED', 'REJECTED')",
            name="ck_institution_review_requests_status_valid",
        ),
        sa.ForeignKeyConstraint(
            ["candidate_user_id"],
            ["app.users.id"],
            name="fk_inst_review_requests_candidate_user_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["reviewed_by"],
            ["app.users.id"],
            name="fk_inst_review_requests_reviewed_by",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_institution_review_requests"),
        schema="app",
    )
    op.create_index(
        "ix_inst_review_requests_status",
        "institution_review_requests",
        ["status"],
        unique=False,
        schema="app",
    )


def downgrade() -> None:
    op.drop_index(
        "ix_inst_review_requests_status",
        table_name="institution_review_requests",
        schema="app",
    )
    op.drop_table("institution_review_requests", schema="app")
    op.drop_table("institution_source_records", schema="app")
    op.drop_table("institution_import_batches", schema="app")
    op.drop_index(
        "ix_institution_aliases_normalised_trgm",
        table_name="institution_aliases",
        schema="app",
    )
    op.drop_index(
        "ix_institution_aliases_institution_id",
        table_name="institution_aliases",
        schema="app",
    )
    op.drop_table("institution_aliases", schema="app")
