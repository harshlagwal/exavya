"""Bootstrap seed script for the initial SUPER_ADMIN staff account with TOTP MFA."""

import asyncio
import os
import sys
from datetime import UTC, datetime

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from sqlalchemy import select

from app.core.config import get_settings
from app.core.security import (
    build_totp_uri,
    encrypt_mfa_secret,
    generate_totp_secret,
    hash_password,
    normalize_email,
)
from app.db.session import build_async_engine, build_session_factory
from app.models import MfaFactor, Role, StaffProfile, User, UserRole


async def seed_super_admin() -> None:
    settings = get_settings()
    engine = build_async_engine(settings)
    factory = build_session_factory(engine)

    admin_email = normalize_email(os.environ.get("EXAVYA_ADMIN_EMAIL", "admin@exavya.edu.in"))
    admin_password = os.environ.get("EXAVYA_ADMIN_PASSWORD", "ExavyaAdmin@2026!")
    admin_name = os.environ.get("EXAVYA_ADMIN_NAME", "Exavya Super Admin")

    async with factory() as db:
        role = await db.scalar(select(Role).where(Role.code == "SUPER_ADMIN"))
        if role is None:
            raise RuntimeError("SUPER_ADMIN role not found. Run migrations / base seed first.")

        user = await db.scalar(select(User).where(User.email_normalized == admin_email))
        if user is None:
            user = User(
                email_normalized=admin_email,
                password_hash=hash_password(admin_password, settings),
                account_status="ACTIVE",
            )
            db.add(user)
            await db.flush()

            db.add(UserRole(user_id=user.id, role_id=role.id))
            db.add(
                StaffProfile(
                    user_id=user.id,
                    display_name=admin_name,
                    staff_status="ACTIVE",
                )
            )
        else:
            user.account_status = "ACTIVE"
            user.password_hash = hash_password(admin_password, settings)
            staff_profile = await db.scalar(
                select(StaffProfile).where(StaffProfile.user_id == user.id)
            )
            if staff_profile is None:
                db.add(
                    StaffProfile(
                        user_id=user.id,
                        display_name=admin_name,
                        staff_status="ACTIVE",
                    )
                )
            else:
                staff_profile.staff_status = "ACTIVE"

        factor = await db.scalar(
            select(MfaFactor).where(
                MfaFactor.user_id == user.id,
                MfaFactor.factor_type == "TOTP",
            )
        )
        now = datetime.now(UTC)
        if factor is None:
            secret = generate_totp_secret()
            encrypted = encrypt_mfa_secret(secret, settings)
            db.add(
                MfaFactor(
                    user_id=user.id,
                    factor_type="TOTP",
                    encrypted_secret=encrypted,
                    verified_at=now,
                )
            )
        else:
            from app.core.security import decrypt_mfa_secret

            secret = decrypt_mfa_secret(factor.encrypted_secret, settings)
            factor.verified_at = now
            factor.disabled_at = None

        await db.commit()

    await engine.dispose()
    uri = build_totp_uri(secret, admin_email)
    print("=== EXAVYA SUPER_ADMIN BOOTSTRAP ===")
    print(f"Email:       {admin_email}")
    print(f"Password:    {admin_password}")
    print(f"TOTP Secret: {secret}")
    print(f"TOTP URI:    {uri}")
    print("Add the TOTP Secret (or scan URI) in Google Authenticator, then sign in at /staff/login.")


if __name__ == "__main__":
    asyncio.run(seed_super_admin())
