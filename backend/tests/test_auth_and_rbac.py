"""Milestone 2 security tests: Argon2id, TOTP, mass-assignment, CSRF, RBAC, and rate limits."""

from unittest.mock import AsyncMock
from uuid import uuid4

from app.common.auth import AuthenticatedPrincipal, get_current_principal
from app.core.config import Settings
from app.core.rate_limit import clear_in_memory_rate_limits
from app.core.security import (
    _totp_at,
    decrypt_mfa_secret,
    encrypt_mfa_secret,
    generate_totp_secret,
    hash_password,
    verify_password,
    verify_totp_code,
)
from app.db.session import get_db_session
from app.main import create_app
from fastapi.testclient import TestClient


def test_argon2id_hash_and_verify() -> None:
    settings = Settings(app_env="test")
    hashed = hash_password("CorrectHorseBatteryStaple!", settings)
    assert hashed.startswith("$argon2id$")

    ok, needs_rehash = verify_password("CorrectHorseBatteryStaple!", hashed, settings)
    assert ok is True
    assert needs_rehash is False

    bad, _ = verify_password("WrongPassword!", hashed, settings)
    assert bad is False


def test_totp_encryption_and_verification() -> None:
    settings = Settings(app_env="test")
    secret = generate_totp_secret()
    encrypted = encrypt_mfa_secret(secret, settings)
    assert encrypted != secret
    assert decrypt_mfa_secret(encrypted, settings) == secret

    import time

    current_step = int(time.time()) // 30
    code = _totp_at(secret, current_step)
    assert verify_totp_code(secret, code) is True
    assert verify_totp_code(secret, "000000") is False


def test_candidate_register_rejects_role_or_is_admin_mass_assignment() -> None:
    clear_in_memory_rate_limits()
    settings = Settings(app_env="test", redis_url="")
    app = create_app(settings)

    with TestClient(app) as client:
        resp_role = client.post(
            "/api/v1/auth/candidates/register",
            json={
                "full_name": "Test Candidate",
                "email": "candidate@example.edu",
                "password": "StrongPassword123!",
                "role": "SUPER_ADMIN",
            },
        )
        assert resp_role.status_code == 422

        resp_admin = client.post(
            "/api/v1/auth/candidates/register",
            json={
                "full_name": "Test Candidate",
                "email": "candidate@example.edu",
                "password": "StrongPassword123!",
                "is_admin": True,
            },
        )
        assert resp_admin.status_code == 422


def test_csrf_blocks_missing_token_on_mutation() -> None:
    settings = Settings(app_env="test", redis_url="")
    app = create_app(settings)
    app.dependency_overrides[get_current_principal] = lambda: AuthenticatedPrincipal(
        user_id=uuid4(),
        session_id=uuid4(),
        email="candidate@example.edu",
        roles=frozenset({"CANDIDATE"}),
        permissions=frozenset(),
    )

    with TestClient(app) as client:
        response = client.post("/api/v1/auth/logout")
        assert response.status_code == 403
        assert response.json()["code"] == "CSRF_FAILED"


def test_rbac_blocks_candidate_from_staff_invite() -> None:
    settings = Settings(app_env="test", redis_url="")
    app = create_app(settings)
    app.dependency_overrides[get_current_principal] = lambda: AuthenticatedPrincipal(
        user_id=uuid4(),
        session_id=uuid4(),
        email="candidate@example.edu",
        roles=frozenset({"CANDIDATE"}),
        permissions=frozenset(),
    )
    app.dependency_overrides[get_db_session] = lambda: AsyncMock()

    with TestClient(app) as client:
        client.cookies.set(settings.csrf_cookie_name, "csrf-test-token")
        response = client.post(
            "/api/v1/auth/staff/invite",
            headers={"X-CSRF-Token": "csrf-test-token"},
            json={"email": "newstaff@example.edu", "roles": ["PROCTOR"]},
        )
        assert response.status_code == 403
        assert response.json()["code"] == "FORBIDDEN"


def test_rate_limit_blocks_excessive_login_attempts() -> None:
    clear_in_memory_rate_limits()
    settings = Settings(app_env="test", redis_url="")
    app = create_app(settings)
    mock_db = AsyncMock()
    mock_db.scalar.return_value = None
    app.dependency_overrides[get_db_session] = lambda: mock_db

    with TestClient(app) as client:
        for _ in range(15):
            resp = client.post(
                "/api/v1/auth/candidates/login",
                json={"email": "nobody@example.edu", "password": "bad"},
            )
            assert resp.status_code == 401

        blocked = client.post(
            "/api/v1/auth/candidates/login",
            json={"email": "nobody@example.edu", "password": "bad"},
        )
        assert blocked.status_code == 429
        assert blocked.json()["code"] == "RATE_LIMITED"
