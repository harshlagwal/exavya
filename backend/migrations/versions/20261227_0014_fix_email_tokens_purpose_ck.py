"""Milestone 14: Drop legacy double-prefixed email_tokens purpose check constraint.

Revision ID: 0014_fix_email_tokens_ck
Revises: 0013_auth_otp_and_totp
Create Date: 2026-12-27 13:41:00+05:30
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0014_fix_email_tokens_ck"
down_revision: str | Sequence[str] | None = "0013_auth_otp_and_totp"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE private.email_tokens "
        "DROP CONSTRAINT IF EXISTS ck_email_tokens_ck_email_tokens_purpose_valid; "
        "ALTER TABLE private.email_tokens "
        "DROP CONSTRAINT IF EXISTS ck_email_tokens_purpose_valid; "
        "ALTER TABLE private.email_tokens "
        "ADD CONSTRAINT ck_email_tokens_purpose_valid "
        "CHECK (purpose IN ('EMAIL_VERIFICATION', 'PASSWORD_RESET', 'STAFF_MFA_RESET'));"
    )


def downgrade() -> None:
    op.execute(
        "ALTER TABLE private.email_tokens "
        "DROP CONSTRAINT IF EXISTS ck_email_tokens_purpose_valid; "
        "ALTER TABLE private.email_tokens "
        "ADD CONSTRAINT ck_email_tokens_purpose_valid "
        "CHECK (purpose IN ('EMAIL_VERIFICATION', 'PASSWORD_RESET'));"
    )
