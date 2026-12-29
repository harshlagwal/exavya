"""Safe admin CLI to reset a staff member's TOTP MFA and issue a single-use re-enrolment link.

Usage:
    python -m scripts.reset_staff_totp --email staff@institution.edu.in --confirm

Never prints passwords, TOTP secrets, or encryption keys. Does not create duplicate accounts.
"""

import argparse
import asyncio
import sys
from datetime import UTC, datetime, timedelta
from urllib.parse import quote

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from app.core.config import Settings, get_settings
from app.core.security import generate_opaque_token, hash_token, normalize_email
from app.db.session import build_async_engine, build_session_factory
from app.models import (
    AuditEvent,
    EmailToken,
    MfaFactor,
    MfaRecoveryCode,
    Session,
    StaffProfile,
    User,
)
from sqlalchemy import delete, select, update


async def issue_staff_mfa_reset(
    *,
    email: str,
    settings: Settings,
    ttl_minutes: int = 60,
) -> str:
    """Disable existing TOTP, revoke sessions, and issue a single-use re-enrolment link."""
    email_norm = normalize_email(email)
    engine = build_async_engine(settings)
    factory = build_session_factory(engine)
    now = datetime.now(UTC)

    try:
        async with factory() as db:
            user = await db.scalar(select(User).where(User.email_normalized == email_norm))
            if user is None:
                raise RuntimeError(f"No account found for {email_norm}.")

            staff_profile = await db.scalar(
                select(StaffProfile).where(StaffProfile.user_id == user.id)
            )
            if staff_profile is None:
                raise RuntimeError(f"Account {email_norm} is not a staff account.")

            # Disable any active TOTP factors (keep historical rows for audit trail)
            await db.execute(
                update(MfaFactor)
                .where(
                    MfaFactor.user_id == user.id,
                    MfaFactor.factor_type == "TOTP",
                    MfaFactor.disabled_at.is_(None),
                )
                .values(disabled_at=now)
            )

            # Remove old one-time recovery codes
            await db.execute(delete(MfaRecoveryCode).where(MfaRecoveryCode.user_id == user.id))

            # Invalidate any previously issued unused STAFF_MFA_RESET tokens
            await db.execute(
                update(EmailToken)
                .where(
                    EmailToken.user_id == user.id,
                    EmailToken.purpose == "STAFF_MFA_RESET",
                    EmailToken.used_at.is_(None),
                )
                .values(used_at=now)
            )

            # Revoke all active sessions so staff must re-authenticate after re-enrolment
            await db.execute(
                update(Session)
                .where(Session.user_id == user.id, Session.revoked_at.is_(None))
                .values(revoked_at=now)
            )

            raw_token = generate_opaque_token(32)
            db.add(
                EmailToken(
                    user_id=user.id,
                    token_hash=hash_token(raw_token),
                    purpose="STAFF_MFA_RESET",
                    expires_at=now + timedelta(minutes=ttl_minutes),
                )
            )
            db.add(
                AuditEvent(
                    actor_user_id=user.id,
                    action="STAFF_MFA_RESET_LINK_ISSUED",
                    target_type="user",
                    target_id=str(user.id),
                )
            )
            await db.commit()
    finally:
        await engine.dispose()

    base = settings.candidate_portal_origin.rstrip("/")
    return (
        f"{base}/staff/accept-invite?mode=reenroll"
        f"&token={quote(raw_token)}&email={quote(email_norm)}"
    )


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Reset a staff member's TOTP MFA and generate a single-use re-enrolment link."
    )
    parser.add_argument("--email", required=True, help="Existing staff account email")
    parser.add_argument(
        "--ttl-minutes",
        type=int,
        default=60,
        help="Link expiry in minutes (default: 60)",
    )
    parser.add_argument(
        "--confirm",
        action="store_true",
        help="Confirm disabling existing TOTP factor and revoking active sessions",
    )
    args = parser.parse_args()

    if not args.confirm:
        print("Refusing to run without --confirm. This disables current TOTP and revokes sessions.")
        sys.exit(2)

    settings = get_settings()
    link = asyncio.run(
        issue_staff_mfa_reset(
            email=args.email,
            settings=settings,
            ttl_minutes=args.ttl_minutes,
        )
    )
    print("=== EXAVYA STAFF TOTP RESET ===")
    print(f"Account:    {normalize_email(args.email)}")
    print(f"Expires in: {args.ttl_minutes} minutes (single-use)")
    print(f"Link:       {link}")
    print("Share this link out-of-band with the verified staff member. No secrets were printed.")


if __name__ == "__main__":
    main()
