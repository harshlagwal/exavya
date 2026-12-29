"""Security tests for Candidate Email OTP, disabled bypasses, and hardened Staff TOTP MFA."""

import time
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest
from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.core.rate_limit import clear_in_memory_rate_limits
from app.core.security import (
    _totp_at,
    encrypt_mfa_secret,
    generate_totp_secret,
    hash_email_otp,
    hash_password,
    hash_recovery_code,
    hash_token,
    verify_email_otp_hash,
    verify_totp_step,
)
from app.db.session import get_db_session
from app.main import create_app
from app.models import EmailOtp, EmailToken, MfaFactor, MfaRecoveryCode, StaffProfile, User
from app.modules.auth import service
from app.modules.auth.schemas import (
    CompletePasswordResetRequest,
    StaffLoginRequest,
    StaffMfaReenrollRequest,
)
from fastapi.testclient import TestClient


def _test_settings() -> Settings:
    return Settings(
        app_env="test",
        redis_url="",
        mfa_encryption_key="x" * 32 + "y" * 12,
        otp_hmac_secret="z" * 32 + "w" * 12,
    )


def test_startup_refuses_missing_placeholder_or_equal_secrets() -> None:
    with pytest.raises(ValueError, match="MFA_ENCRYPTION_KEY"):
        Settings(
            app_env="development",
            mfa_encryption_key="AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
            otp_hmac_secret="a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8",
        ).assert_production_safe()

    with pytest.raises(ValueError, match="OTP_HMAC_SECRET"):
        Settings(
            app_env="development",
            mfa_encryption_key="m1n2o3p4q5r6s7t8u9v0w1x2y3z4a5b6c7d8",
            otp_hmac_secret="",
        ).assert_production_safe()

    same = "s1t2u3v4w5x6y7z8a9b0c1d2e3f4g5h6i7j8"
    with pytest.raises(ValueError, match="separate distinct keys"):
        Settings(
            app_env="development",
            mfa_encryption_key=same,
            otp_hmac_secret=same,
        ).assert_production_safe()

    # Valid distinct keys pass
    Settings(
        app_env="development",
        mfa_encryption_key="m1n2o3p4q5r6s7t8u9v0w1x2y3z4a5b6c7d8",
        otp_hmac_secret="k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6a7b8",
    ).assert_production_safe()


def test_keyed_otp_hash_and_totp_step_verification() -> None:
    s = _test_settings()
    digest = hash_email_otp("user@example.edu", "SIGNUP", "123456", s)
    assert digest != "123456"
    assert verify_email_otp_hash("user@example.edu", "SIGNUP", "123456", digest, s) is True
    # Wrong OTP
    assert verify_email_otp_hash("user@example.edu", "SIGNUP", "654321", digest, s) is False
    # Bound to email and purpose
    assert verify_email_otp_hash("other@example.edu", "SIGNUP", "123456", digest, s) is False
    assert verify_email_otp_hash("user@example.edu", "PASSWORD_RESET", "123456", digest, s) is False

    secret = generate_totp_secret()
    step = int(time.time()) // 30
    code = _totp_at(secret, step)
    assert verify_totp_step(secret, code, window=1) == step
    assert verify_totp_step(secret, "000000", window=1) is None


def test_old_candidate_register_and_dev_totp_routes_removed() -> None:
    clear_in_memory_rate_limits()
    app = create_app(_test_settings())
    with TestClient(app) as client:
        reg = client.post(
            "/api/v1/auth/candidates/register",
            json={
                "full_name": "Bypass Attempt",
                "email": "bypass@example.edu",
                "password": "StrongPassword123!",
            },
        )
        assert reg.status_code == 410

        dev_totp = client.get("/api/v1/auth/staff/dev-totp?email=admin@exavya.edu.in")
        assert dev_totp.status_code == 404


def test_otp_request_rate_limit_enforced_per_email() -> None:
    clear_in_memory_rate_limits()
    settings = _test_settings()
    app = create_app(settings)
    mock_db = AsyncMock()
    mock_db.add = MagicMock()
    mock_db.scalar.return_value = None
    mock_db.execute.return_value = MagicMock()
    app.dependency_overrides[get_db_session] = lambda: mock_db
    app.dependency_overrides[get_settings] = lambda: settings

    with TestClient(app) as client:
        for _ in range(5):
            resp = client.post(
                "/api/v1/auth/otp/request",
                json={"email": "student@example.edu", "purpose": "SIGNUP"},
            )
            assert resp.status_code == 200
            assert "verification code" in resp.json()["message"].lower()

        blocked = client.post(
            "/api/v1/auth/otp/request",
            json={"email": "student@example.edu", "purpose": "SIGNUP"},
        )
        assert blocked.status_code == 429
        assert blocked.json()["code"] == "RATE_LIMITED"


@pytest.mark.asyncio
async def test_verify_email_otp_wrong_expired_reused_and_valid() -> None:
    settings = _test_settings()
    now = datetime.now(UTC)

    # 1. Valid OTP returns single-use setup token
    valid_row = EmailOtp(
        id=uuid4(),
        email_normalized="cand@example.edu",
        purpose="SIGNUP",
        otp_hash=hash_email_otp("cand@example.edu", "SIGNUP", "246810", settings),
        attempts=0,
        created_at=now,
        expires_at=now + timedelta(minutes=10),
        resend_available_at=now + timedelta(seconds=60),
    )
    db = AsyncMock()
    db.scalar.return_value = valid_row
    db.add = MagicMock()
    setup_tok, ttl = await service.verify_email_otp(
        db, email="cand@example.edu", purpose="SIGNUP", otp="246810", settings=settings
    )
    assert len(setup_tok) >= 20
    assert ttl == 900
    assert valid_row.consumed_at is not None
    assert valid_row.setup_token_hash == hash_token(setup_tok)

    # 2. Wrong OTP increments attempts and consumes after 5 failures
    wrong_row = EmailOtp(
        id=uuid4(),
        email_normalized="cand@example.edu",
        purpose="SIGNUP",
        otp_hash=hash_email_otp("cand@example.edu", "SIGNUP", "111222", settings),
        attempts=4,
        created_at=now,
        expires_at=now + timedelta(minutes=10),
        resend_available_at=now + timedelta(seconds=60),
    )
    db_wrong = AsyncMock()
    db_wrong.scalar.return_value = wrong_row
    with pytest.raises(AppError) as exc_info:
        await service.verify_email_otp(
            db_wrong, email="cand@example.edu", purpose="SIGNUP", otp="999999", settings=settings
        )
    assert exc_info.value.code == "INVALID_OR_EXPIRED_OTP"
    assert wrong_row.attempts == 5
    assert wrong_row.consumed_at is not None

    # 3. Expired OTP rejected
    expired_row = EmailOtp(
        id=uuid4(),
        email_normalized="cand@example.edu",
        purpose="SIGNUP",
        otp_hash=hash_email_otp("cand@example.edu", "SIGNUP", "333444", settings),
        attempts=0,
        created_at=now - timedelta(minutes=15),
        expires_at=now - timedelta(minutes=5),
        resend_available_at=now - timedelta(minutes=14),
    )
    db_exp = AsyncMock()
    db_exp.scalar.return_value = expired_row
    with pytest.raises(AppError) as exc_exp:
        await service.verify_email_otp(
            db_exp, email="cand@example.edu", purpose="SIGNUP", otp="333444", settings=settings
        )
    assert exc_exp.value.code == "INVALID_OR_EXPIRED_OTP"

    # 4. Reused OTP (no unconsumed row returned) rejected
    db_reused = AsyncMock()
    db_reused.scalar.return_value = None
    with pytest.raises(AppError) as exc_reuse:
        await service.verify_email_otp(
            db_reused, email="cand@example.edu", purpose="SIGNUP", otp="246810", settings=settings
        )
    assert exc_reuse.value.code == "INVALID_OR_EXPIRED_OTP"


@pytest.mark.asyncio
async def test_otp_password_reset_blocks_staff_and_admin() -> None:
    settings = _test_settings()
    staff_user = User(
        id=uuid4(),
        email_normalized="staff@example.edu",
        password_hash=hash_password("StaffPassword123!", settings),
        account_status="ACTIVE",
    )
    staff_profile = StaffProfile(
        user_id=staff_user.id,
        display_name="Staff One",
        staff_status="ACTIVE",
    )

    # request_email_otp silently returns None for staff account
    db = AsyncMock()
    db.scalar.side_effect = [None, staff_user, staff_profile]
    res = await service.request_email_otp(
        db,
        email="staff@example.edu",
        purpose="PASSWORD_RESET",
        client_ip="127.0.0.1",
        settings=settings,
    )
    assert res is None

    # complete_candidate_password_reset explicitly forbids staff account
    now = datetime.now(UTC)
    tok = "setup-token-1234567890-abcdef"
    otp_row = EmailOtp(
        id=uuid4(),
        email_normalized="staff@example.edu",
        purpose="PASSWORD_RESET",
        otp_hash="x",
        attempts=0,
        created_at=now,
        expires_at=now + timedelta(minutes=10),
        resend_available_at=now + timedelta(seconds=60),
        consumed_at=now,
        setup_token_hash=hash_token(tok),
        setup_token_expires_at=now + timedelta(minutes=15),
    )
    db2 = AsyncMock()
    db2.scalar.side_effect = [otp_row, staff_user, staff_profile]
    with pytest.raises(AppError) as exc_info:
        await service.complete_candidate_password_reset(
            db2,
            CompletePasswordResetRequest(
                email="staff@example.edu",
                setup_token=tok,
                new_password="NewStrongPassword123!",
            ),
            settings,
        )
    assert exc_info.value.status_code == 403
    assert exc_info.value.code == "FORBIDDEN"


@pytest.mark.asyncio
async def test_staff_totp_unverified_replay_lockout_and_recovery_code() -> None:
    settings = _test_settings()
    secret = generate_totp_secret()
    step = int(time.time()) // 30
    valid_code = _totp_at(secret, step)
    now = datetime.now(UTC)

    user = User(
        id=uuid4(),
        email_normalized="admin@example.edu",
        password_hash=hash_password("AdminPassword123!", settings),
        account_status="ACTIVE",
    )
    staff_profile = StaffProfile(user_id=user.id, display_name="Admin", staff_status="ACTIVE")

    # 1. Existing staff with verified_at = None gets MFA_NOT_VERIFIED (clear confirm path)
    unverified_factor = MfaFactor(
        id=uuid4(),
        user_id=user.id,
        factor_type="TOTP",
        encrypted_secret=encrypt_mfa_secret(secret, settings),
        verified_at=None,
        failed_attempts=0,
    )
    db_unv = AsyncMock()
    db_unv.scalar.side_effect = [user, staff_profile, unverified_factor]
    with pytest.raises(AppError) as exc_unv:
        await service.login_staff(
            db_unv,
            StaffLoginRequest(
                email="admin@example.edu",
                password="AdminPassword123!",
                totp_code=valid_code,
            ),
            settings,
        )
    assert exc_unv.value.code == "MFA_NOT_VERIFIED"

    # 2. Valid TOTP login succeeds and stores last_used_step; immediate replay is blocked
    verified_factor = MfaFactor(
        id=uuid4(),
        user_id=user.id,
        factor_type="TOTP",
        encrypted_secret=encrypt_mfa_secret(secret, settings),
        verified_at=now - timedelta(days=1),
        last_used_step=None,
        failed_attempts=0,
    )
    db_ok = AsyncMock()
    db_ok.add = MagicMock()
    db_ok.scalar.side_effect = [user, staff_profile, verified_factor]
    tokens = await service.login_staff(
        db_ok,
        StaffLoginRequest(
            email="admin@example.edu",
            password="AdminPassword123!",
            totp_code=valid_code,
        ),
        settings,
    )
    assert tokens.session_token
    assert verified_factor.last_used_step == step

    db_replay = AsyncMock()
    db_replay.add = MagicMock()
    db_replay.scalar.side_effect = [user, staff_profile, verified_factor]
    with pytest.raises(AppError) as exc_rep:
        await service.login_staff(
            db_replay,
            StaffLoginRequest(
                email="admin@example.edu",
                password="AdminPassword123!",
                totp_code=valid_code,
            ),
            settings,
        )
    assert exc_rep.value.status_code == 401
    assert verified_factor.failed_attempts == 1

    # 3. Lockout after 5 consecutive failures
    verified_factor.failed_attempts = 4
    db_lock = AsyncMock()
    db_lock.add = MagicMock()
    db_lock.scalar.side_effect = [user, staff_profile, verified_factor]
    with pytest.raises(AppError):
        await service.login_staff(
            db_lock,
            StaffLoginRequest(
                email="admin@example.edu",
                password="AdminPassword123!",
                totp_code="000000",
            ),
            settings,
        )
    assert verified_factor.failed_attempts == 5
    assert verified_factor.locked_until is not None and verified_factor.locked_until > now

    db_locked = AsyncMock()
    db_locked.scalar.side_effect = [user, staff_profile, verified_factor]
    with pytest.raises(AppError) as exc_lock:
        await service.login_staff(
            db_locked,
            StaffLoginRequest(
                email="admin@example.edu",
                password="AdminPassword123!",
                totp_code=valid_code,
            ),
            settings,
        )
    assert exc_lock.value.code == "MFA_LOCKED"

    # 4. Recovery code works once after lockout expires
    verified_factor.locked_until = None
    verified_factor.failed_attempts = 0
    rec_raw = "ABCD-EFGH-2345"
    rec_row = MfaRecoveryCode(
        id=uuid4(),
        user_id=user.id,
        code_hash=hash_recovery_code(rec_raw, settings),
    )
    db_rec = AsyncMock()
    db_rec.add = MagicMock()
    db_rec.scalar.side_effect = [user, staff_profile, verified_factor, rec_row]
    rec_tokens = await service.login_staff(
        db_rec,
        StaffLoginRequest(
            email="admin@example.edu",
            password="AdminPassword123!",
            totp_code=rec_raw,
        ),
        settings,
    )
    assert rec_tokens.session_token
    assert rec_row.used_at is not None


@pytest.mark.asyncio
async def test_staff_mfa_reenroll_reuses_same_user_and_consumes_token() -> None:
    settings = _test_settings()
    now = datetime.now(UTC)
    existing_user = User(
        id=uuid4(),
        email_normalized="staff@example.edu",
        password_hash=hash_password("StaffPassword123!", settings),
        account_status="ACTIVE",
    )
    raw_reset = "reset-token-1234567890-abcdef"
    token_row = EmailToken(
        id=uuid4(),
        user_id=existing_user.id,
        token_hash=hash_token(raw_reset),
        purpose="STAFF_MFA_RESET",
        created_at=now,
        expires_at=now + timedelta(hours=1),
    )

    db = AsyncMock()
    db.add = MagicMock()
    db.scalar.side_effect = [token_row, existing_user]
    returned_user, totp_uri = await service.reenroll_staff_mfa(
        db,
        StaffMfaReenrollRequest(token=raw_reset, email="staff@example.edu"),
        settings,
    )
    assert returned_user.id == existing_user.id
    assert totp_uri.startswith("otpauth://totp/")
    assert token_row.used_at is not None

    # Reusing the same reset link fails
    db_reuse = AsyncMock()
    db_reuse.scalar.return_value = token_row
    with pytest.raises(AppError) as exc_reuse:
        await service.reenroll_staff_mfa(
            db_reuse,
            StaffMfaReenrollRequest(token=raw_reset, email="staff@example.edu"),
            settings,
        )
    assert exc_reuse.value.code == "INVALID_OR_EXPIRED_TOKEN"
    _ = SimpleNamespace  # keep import clean if needed
