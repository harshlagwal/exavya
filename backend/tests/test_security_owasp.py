"""Milestone 7 OWASP & security hardening tests (CORS, docs exposure, audit RBAC, headers)."""

from unittest.mock import AsyncMock
from uuid import uuid4

from app.common.auth import AuthenticatedPrincipal, get_current_principal
from app.core.config import Settings
from app.db.session import get_db_session
from app.main import create_app
from fastapi.testclient import TestClient


def test_openapi_docs_disabled_in_production() -> None:
    settings = Settings(
        app_env="production",
        redis_url="",
        mfa_encryption_key="test-prod-mfa-key-32-bytes-minimum-val",
        otp_hmac_secret="test-prod-otp-hmac-key-32-bytes-min-val",
    )
    app = create_app(settings)
    with TestClient(app) as client:
        assert client.get("/docs").status_code == 404
        assert client.get("/openapi.json").status_code == 404


def test_cors_allows_configured_origin_and_blocks_evil_origin() -> None:
    settings = Settings(
        app_env="test",
        redis_url="",
        candidate_portal_origin="https://portal.example.edu",
        staff_portal_origin="https://ops.example.edu",
    )
    app = create_app(settings)
    with TestClient(app) as client:
        good = client.options(
            "/api/v1/health/live",
            headers={
                "Origin": "https://portal.example.edu",
                "Access-Control-Request-Method": "GET",
            },
        )
        assert good.headers.get("access-control-allow-origin") == "https://portal.example.edu"

        evil = client.options(
            "/api/v1/health/live",
            headers={
                "Origin": "https://evil.attacker.example",
                "Access-Control-Request-Method": "GET",
            },
        )
        assert "access-control-allow-origin" not in evil.headers


def test_audit_events_and_role_assign_require_role_assign_permission() -> None:
    settings = Settings(app_env="test", redis_url="")
    app = create_app(settings)
    app.dependency_overrides[get_current_principal] = lambda: AuthenticatedPrincipal(
        user_id=uuid4(),
        session_id=uuid4(),
        email="proctor@example.edu",
        roles=frozenset({"PROCTOR"}),
        permissions=frozenset({"candidate:read", "proctoring:review"}),
    )
    app.dependency_overrides[get_db_session] = lambda: AsyncMock()

    with TestClient(app) as client:
        client.cookies.set(settings.csrf_cookie_name, "csrf-tok")
        assert client.get("/api/v1/staff/audit-events").status_code == 403
        assert (
            client.post(
                f"/api/v1/staff/users/{uuid4()}/roles",
                headers={"X-CSRF-Token": "csrf-tok"},
                json={"roles": ["SUPER_ADMIN"]},
            ).status_code
            == 403
        )
