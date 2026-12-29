"""Milestone 13: Email OTPs, MFA replay/lockout columns, recovery codes, and staff MFA reset.

Revision ID: 0013_auth_otp_and_totp
Revises: 0012_appeals_phase5
Create Date: 2026-12-27 13:35:00+05:30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0013_auth_otp_and_totp"
down_revision: str | Sequence[str] | None = "0012_appeals_phase5"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. Extend private.email_tokens purpose check to include STAFF_MFA_RESET (additive)
    op.execute(
        "ALTER TABLE private.email_tokens "
        "DROP CONSTRAINT IF EXISTS ck_email_tokens_ck_email_tokens_purpose_valid; "
        "ALTER TABLE private.email_tokens "
        "DROP CONSTRAINT IF EXISTS ck_email_tokens_purpose_valid; "
        "ALTER TABLE private.email_tokens "
        "ADD CONSTRAINT ck_email_tokens_purpose_valid "
        "CHECK (purpose IN ('EMAIL_VERIFICATION', 'PASSWORD_RESET', 'STAFF_MFA_RESET'));"
    )

    # 2. Add replay protection & lockout columns to private.mfa_factors (additive)
    op.add_column(
        "mfa_factors",
        sa.Column("last_used_step", sa.BigInteger(), nullable=True),
        schema="private",
    )
    op.add_column(
        "mfa_factors",
        sa.Column("failed_attempts", sa.Integer(), server_default="0", nullable=False),
        schema="private",
    )
    op.add_column(
        "mfa_factors",
        sa.Column("locked_until", sa.DateTime(timezone=True), nullable=True),
        schema="private",
    )

    # 3. Create private.email_otps for keyed-hash 6-digit OTP + bound setup tokens
    op.create_table(
        "email_otps",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("email_normalized", sa.String(length=320), nullable=False),
        sa.Column("purpose", sa.String(length=32), nullable=False),
        sa.Column("otp_hash", sa.String(length=128), nullable=False),
        sa.Column("attempts", sa.Integer(), server_default="0", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("resend_available_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("setup_token_hash", sa.String(length=128), nullable=True),
        sa.Column("setup_token_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("setup_token_used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("request_ip_hash", sa.String(length=128), nullable=True),
        sa.CheckConstraint(
            "purpose IN ('SIGNUP', 'PASSWORD_RESET')",
            name="ck_email_otps_purpose_valid",
        ),
        sa.CheckConstraint(
            "expires_at > created_at",
            name="ck_email_otps_expires_after_created",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_email_otps"),
        sa.UniqueConstraint("setup_token_hash", name="uq_email_otps_setup_token_hash"),
        schema="private",
    )
    op.create_index(
        "ix_email_otps_email_purpose",
        "email_otps",
        ["email_normalized", "purpose"],
        unique=False,
        schema="private",
    )

    # 4. Create private.mfa_recovery_codes for single-use staff backup codes
    op.create_table(
        "mfa_recovery_codes",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("code_hash", sa.String(length=128), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["app.users.id"],
            name="fk_mfa_recovery_codes_user_id_users",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_mfa_recovery_codes"),
        sa.UniqueConstraint("code_hash", name="uq_mfa_recovery_codes_code_hash"),
        schema="private",
    )
    op.create_index(
        "ix_mfa_recovery_codes_user_id",
        "mfa_recovery_codes",
        ["user_id"],
        unique=False,
        schema="private",
    )


def downgrade() -> None:
    op.drop_index(
        "ix_mfa_recovery_codes_user_id",
        table_name="mfa_recovery_codes",
        schema="private",
    )
    op.drop_table("mfa_recovery_codes", schema="private")

    op.drop_index(
        "ix_email_otps_email_purpose",
        table_name="email_otps",
        schema="private",
    )
    op.drop_table("email_otps", schema="private")

    op.drop_column("mfa_factors", "locked_until", schema="private")
    op.drop_column("mfa_factors", "failed_attempts", schema="private")
    op.drop_column("mfa_factors", "last_used_step", schema="private")

    op.execute(
        "ALTER TABLE private.email_tokens "
        "DROP CONSTRAINT IF EXISTS ck_email_tokens_purpose_valid; "
        "ALTER TABLE private.email_tokens "
        "ADD CONSTRAINT ck_email_tokens_purpose_valid "
        "CHECK (purpose IN ('EMAIL_VERIFICATION', 'PASSWORD_RESET'));"
    )
