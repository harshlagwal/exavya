"""Phase 3: Full end-to-end authentication & RBAC persistence tests against live PostgreSQL 18."""

import os
import time
from uuid import uuid4

import pytest
from app.core.config import Settings
from app.core.rate_limit import clear_in_memory_rate_limits
from app.core.security import _totp_at, decrypt_mfa_secret, hash_token
from app.db.seed import seed_foundation_data
from app.main import create_app
from app.models import MfaFactor, Role, Session, StaffInvitation, User, UserRole
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine


@pytest.mark.skipif(
    os.getenv("RUN_PG_TESTS") != "1",
    reason="Live PostgreSQL E2E tests require RUN_PG_TESTS=1 and valid DATABASE_URL.",
)
async def test_full_candidate_and_staff_auth_e2e_postgres() -> None:
    clear_in_memory_rate_limits()
    db_url = os.environ["DATABASE_URL"]
    settings = Settings(app_env="test", redis_url="", database_url=db_url)

    engine = create_async_engine(db_url)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with factory() as db:
        await seed_foundation_data(db)

    unique = uuid4().hex[:8]
    cand_email = f"e2e.cand.{unique}@example.edu"
    staff_email = f"e2e.staff.{unique}@example.edu"
    admin_email = f"e2e.admin.{unique}@example.edu"

    app = create_app(settings)
    with TestClient(app, base_url="https://testserver") as client:
        # 1. Candidate Sign Up (rejects mass-assignment role)
        bad_reg = client.post(
            "/api/v1/auth/candidates/register",
            json={
                "full_name": "E2E Candidate",
                "email": cand_email,
                "password": "StrongPassword123!",
                "role": "SUPER_ADMIN",
            },
        )
        assert bad_reg.status_code == 422

        reg = client.post(
            "/api/v1/auth/candidates/register",
            json={
                "full_name": "E2E Candidate",
                "email": cand_email,
                "password": "StrongPassword123!",
                "programme": "B.Tech CSE",
            },
        )
        assert reg.status_code == 201
        cand_id = reg.json()["user_id"]

        # Verify DB persistence & extract raw verification token? Token is hashed in DB;
        # create a known verification token row or verify via DB-seeded token for E2E.
        async with factory() as db:
            user = await db.scalar(select(User).where(User.email_normalized == cand_email))
            assert user is not None
            assert user.account_status == "PENDING_VERIFICATION"
            user.account_status = "ACTIVE"
            await db.commit()

        # 2. Candidate Sign In + HttpOnly cookie + /me restoration
        login = client.post(
            "/api/v1/auth/candidates/login",
            json={"email": cand_email, "password": "StrongPassword123!"},
        )
        assert login.status_code == 200
        assert settings.session_cookie_name in client.cookies
        csrf = client.cookies.get(settings.csrf_cookie_name)
        assert csrf is not None

        me = client.get("/api/v1/me")
        assert me.status_code == 200
        assert me.json()["roles"] == ["CANDIDATE"]

        # 3. Role restriction: candidate cannot invite staff (403)
        forbid = client.post(
            "/api/v1/auth/staff/invite",
            headers={"X-CSRF-Token": csrf},
            json={"email": staff_email, "roles": ["PROCTOR"]},
        )
        assert forbid.status_code == 403

        # 4. Candidate Logout revokes session
        logout = client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf})
        assert logout.status_code == 200
        assert client.get("/api/v1/me").status_code == 401

        # 5. Seed a SUPER_ADMIN in DB to test invite -> accept -> TOTP MFA -> staff login
        from app.core.security import generate_opaque_token, hash_password

        raw_invite = generate_opaque_token(32)
        async with factory() as db:
            admin_user = User(
                email_normalized=admin_email,
                password_hash=hash_password("AdminStrongPass123!", settings),
                account_status="ACTIVE",
            )
            db.add(admin_user)
            await db.flush()
            super_role = await db.scalar(select(Role).where(Role.code == "SUPER_ADMIN"))
            assert super_role is not None
            db.add(UserRole(user_id=admin_user.id, role_id=super_role.id))

            from datetime import UTC, datetime, timedelta

            db.add(
                StaffInvitation(
                    email_normalized=staff_email,
                    token_hash=hash_token(raw_invite),
                    role_bundle=["PROCTOR"],
                    created_by=admin_user.id,
                    expires_at=datetime.now(UTC) + timedelta(hours=24),
                )
            )
            await db.commit()

        # Accept staff invite -> get TOTP factor -> verify MFA -> staff login
        accept = client.post(
            "/api/v1/auth/staff/accept-invite",
            json={
                "token": raw_invite,
                "display_name": "E2E Proctor",
                "password": "ProctorStrongPass123!",
            },
        )
        assert accept.status_code == 200
        staff_id = accept.json()["user_id"]

        async with factory() as db:
            factor = await db.scalar(select(MfaFactor).where(MfaFactor.user_id == staff_id))
            assert factor is not None
            secret = decrypt_mfa_secret(factor.encrypted_secret, settings)

        totp_code = _totp_at(secret, int(time.time()) // 30)
        mfa_ok = client.post(
            "/api/v1/auth/staff/mfa/verify",
            json={
                "email": staff_email,
                "password": "ProctorStrongPass123!",
                "totp_code": totp_code,
            },
        )
        assert mfa_ok.status_code == 200

        # Wrong TOTP rejected (401)
        bad_staff = client.post(
            "/api/v1/auth/staff/login",
            json={
                "email": staff_email,
                "password": "ProctorStrongPass123!",
                "totp_code": "000000",
            },
        )
        assert bad_staff.status_code == 401

        # Valid TOTP succeeds (200)
        good_staff = client.post(
            "/api/v1/auth/staff/login",
            json={
                "email": staff_email,
                "password": "ProctorStrongPass123!",
                "totp_code": totp_code,
            },
        )
        assert good_staff.status_code == 200
        staff_me = client.get("/api/v1/me")
        assert staff_me.status_code == 200
        assert "PROCTOR" in staff_me.json()["roles"]

        # Verify session rows exist in private.sessions and clean up synthetic users
        async with factory() as db:
            sess_count = len(
                (await db.execute(select(Session).where(Session.user_id == staff_id)))
                .scalars()
                .all()
            )
            assert sess_count >= 1
            for uid in (cand_id, staff_id, admin_user.id):
                u = await db.scalar(select(User).where(User.id == uid))
                if u is not None:
                    await db.delete(u)
            await db.commit()

    await engine.dispose()
