"""Milestone 0 baseline tests for health, error envelopes, and log redaction."""

from unittest.mock import AsyncMock, MagicMock

from app.core.config import Settings
from app.core.logging import REDACTED, redact_value
from app.main import create_app
from fastapi.testclient import TestClient


def _make_test_app(redis_url: str = "") -> TestClient:
    settings = Settings(app_env="test", redis_url=redis_url)
    app = create_app(settings)
    return TestClient(app)


def test_liveness_returns_ok_and_request_id() -> None:
    with _make_test_app() as client:
        response = client.get("/api/v1/health/live", headers={"X-Request-ID": "req-123"})
        assert response.status_code == 200
        assert response.json() == {"status": "ok", "service": "assessment-api"}
        assert response.headers["X-Request-ID"] == "req-123"
        assert response.headers["X-Content-Type-Options"] == "nosniff"
        assert response.headers["X-Frame-Options"] == "DENY"


def test_readiness_returns_503_when_postgres_unavailable() -> None:
    settings = Settings(app_env="test", redis_url="")
    app = create_app(settings)
    with TestClient(app) as client:
        mock_engine = MagicMock()
        mock_engine.connect.side_effect = RuntimeError("db down")
        app.state.db_engine = mock_engine
        response = client.get("/api/v1/health/ready")
        assert response.status_code == 503
        body = response.json()
        assert body["status"] == "degraded"
        assert body["dependencies"]["postgres"] == "unavailable"


def test_readiness_returns_200_when_postgres_ok() -> None:
    settings = Settings(app_env="test", redis_url="")
    app = create_app(settings)
    with TestClient(app) as client:
        mock_conn = AsyncMock()
        mock_conn.execute = AsyncMock(return_value=None)
        mock_ctx = AsyncMock()
        mock_ctx.__aenter__.return_value = mock_conn
        mock_ctx.__aexit__.return_value = False
        mock_engine = MagicMock()
        mock_engine.connect.return_value = mock_ctx
        app.state.db_engine = mock_engine

        response = client.get("/api/v1/health/ready")
        assert response.status_code == 200
        assert response.json() == {
            "status": "ready",
            "dependencies": {"postgres": "ok", "redis": "not_configured"},
        }


def test_not_found_returns_consistent_error_envelope() -> None:
    with _make_test_app() as client:
        response = client.get("/api/v1/does-not-exist")
        assert response.status_code == 404
        body = response.json()
        assert body["code"] == "HTTP_404"
        assert "request_id" in body


def test_redact_value_hides_sensitive_keys() -> None:
    sample = {
        "email": "student@example.edu",
        "password": "my-secret-password",
        "nested": {"session_token": "abc123", "answer_key": "option-a"},
    }
    redacted = redact_value(sample)
    assert redacted["email"] == "student@example.edu"
    assert redacted["password"] == REDACTED
    assert redacted["nested"]["session_token"] == REDACTED
    assert redacted["nested"]["answer_key"] == REDACTED
