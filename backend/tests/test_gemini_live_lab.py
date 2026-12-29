"""Unit tests for isolated Gemini Live Lab session creation & status (mocked SDK)."""

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from app.common.auth import AuthenticatedPrincipal, get_current_principal
from app.core.config import Settings, get_settings
from app.core.rate_limit import clear_in_memory_rate_limits
from app.main import create_app
from app.modules.gemini_live_lab import service as lab_service
from fastapi.testclient import TestClient
from pydantic import ValidationError


def _admin_principal() -> AuthenticatedPrincipal:
    return AuthenticatedPrincipal(
        user_id=uuid4(),
        session_id=uuid4(),
        email="admin@example.edu",
        roles=frozenset({"SUPER_ADMIN"}),
        permissions=frozenset({"role:assign"}),
    )


def _non_admin_principal() -> AuthenticatedPrincipal:
    return AuthenticatedPrincipal(
        user_id=uuid4(),
        session_id=uuid4(),
        email="candidate@example.edu",
        roles=frozenset({"CANDIDATE"}),
        permissions=frozenset(),
    )


def _csrf_headers(client: TestClient) -> dict[str, str]:
    token = "test-csrf-gemini-live"
    client.cookies.set(Settings().csrf_cookie_name, token)
    return {"X-CSRF-Token": token}


def test_settings_validation_and_secret_redaction() -> None:
    s_600 = Settings(gemini_live_lab_max_session_seconds=600)
    assert s_600.gemini_live_lab_max_session_seconds == 600

    with pytest.raises(ValidationError):
        Settings.model_validate({"gemini_live_lab_max_session_seconds": 10})
    with pytest.raises(ValidationError):
        Settings.model_validate({"gemini_live_lab_max_session_seconds": 1200})

    leaked = (
        "Failed with key=AIzaFakeSecret123456789 and token auth_tokens/abcDEF123456 "
        "x-goog-api-key: AQ.FakeGoogleKey987654321"
    )
    redacted = lab_service.redact_secrets(leaked, ("myCustomSecretValue",))
    assert "AIzaFakeSecret123456789" not in redacted
    assert "auth_tokens/abcDEF123456" not in redacted
    assert "AQ.FakeGoogleKey987654321" not in redacted
    assert "[REDACTED]" in redacted


def test_status_endpoint_never_leaks_secret() -> None:
    secret_key = "AIzaSuperSecretNeverLeakKey999"
    s_ok = Settings(
        app_env="development",
        redis_url="",
        mfa_encryption_key="test-dev-mfa-key-32-bytes-minimum-val",
        otp_hmac_secret="test-dev-otp-hmac-key-32-bytes-min-val",
        gemini_live_lab_enabled=True,
        gemini_api_key=secret_key,
        gemini_live_model="gemini-live-1",
        gemini_live_lab_max_session_seconds=600,
    )
    app = create_app(s_ok)
    app.dependency_overrides[get_settings] = lambda: s_ok
    app.dependency_overrides[get_current_principal] = _admin_principal
    with TestClient(app) as client:
        resp = client.get("/api/v1/dev/gemini-live/status")
        assert resp.status_code == 200
        body = resp.json()
        assert body["enabled"] is True
        assert body["api_key_configured"] is True
        assert body["model"] == "gemini-live-1"
        assert body["max_session_seconds"] == 600
        assert body["sdk_compatible"] is True
        assert body["available"] is True
        assert secret_key not in resp.text

    # Non-admin blocked from status endpoint
    app.dependency_overrides[get_current_principal] = _non_admin_principal
    with TestClient(app) as client:
        assert client.get("/api/v1/dev/gemini-live/status").status_code == 403


def test_gemini_live_disabled_production_missing_key_and_auth() -> None:
    clear_in_memory_rate_limits()

    # 1) Feature disabled -> 403
    s_disabled = Settings(
        app_env="development",
        redis_url="",
        mfa_encryption_key="test-dev-mfa-key-32-bytes-minimum-val",
        otp_hmac_secret="test-dev-otp-hmac-key-32-bytes-min-val",
        gemini_live_lab_enabled=False,
        gemini_api_key="AIzaFakeKey123",
    )
    app = create_app(s_disabled)
    app.dependency_overrides[get_settings] = lambda: s_disabled
    app.dependency_overrides[get_current_principal] = _admin_principal
    with TestClient(app) as client:
        r1 = client.post(
            "/api/v1/dev/gemini-live/sessions",
            headers=_csrf_headers(client),
            json={"language": "en-IN"},
        )
        assert r1.status_code == 403
        assert r1.json()["code"] == "GEMINI_LIVE_LAB_DISABLED"

    # 2) Production blocked even if flag is enabled -> 403
    s_prod = Settings(
        app_env="production",
        redis_url="",
        mfa_encryption_key="test-prod-mfa-key-32-bytes-minimum-val",
        otp_hmac_secret="test-prod-otp-hmac-key-32-bytes-min-val",
        evidence_storage_backend="s3",
        evidence_s3_bucket="prod-bucket",
        gemini_live_lab_enabled=True,
        gemini_api_key="AIzaFakeKey123",
    )
    app_prod = create_app(s_prod)
    app_prod.dependency_overrides[get_settings] = lambda: s_prod
    app_prod.dependency_overrides[get_current_principal] = _admin_principal
    with TestClient(app_prod) as client:
        r2 = client.post(
            "/api/v1/dev/gemini-live/sessions",
            headers=_csrf_headers(client),
            json={"language": "en-IN"},
        )
        assert r2.status_code == 403
        assert r2.json()["code"] == "GEMINI_LIVE_LAB_UNAVAILABLE"

    # 3) Missing API key -> 503
    s_nokey = Settings(
        app_env="development",
        redis_url="",
        mfa_encryption_key="test-dev-mfa-key-32-bytes-minimum-val",
        otp_hmac_secret="test-dev-otp-hmac-key-32-bytes-min-val",
        gemini_live_lab_enabled=True,
        gemini_api_key="",
    )
    app_nokey = create_app(s_nokey)
    app_nokey.dependency_overrides[get_settings] = lambda: s_nokey
    app_nokey.dependency_overrides[get_current_principal] = _admin_principal
    with TestClient(app_nokey) as client:
        r3 = client.post(
            "/api/v1/dev/gemini-live/sessions",
            headers=_csrf_headers(client),
            json={"language": "hi-IN"},
        )
        assert r3.status_code == 503
        assert r3.json()["code"] == "GEMINI_API_KEY_MISSING"

    # 4) Unauthorized user & unsupported language -> 403 / 422
    s_ok = Settings(
        app_env="development",
        redis_url="",
        mfa_encryption_key="test-dev-mfa-key-32-bytes-minimum-val",
        otp_hmac_secret="test-dev-otp-hmac-key-32-bytes-min-val",
        gemini_live_lab_enabled=True,
        gemini_api_key="AIzaFakeKey123",
    )
    app_ok = create_app(s_ok)
    app_ok.dependency_overrides[get_settings] = lambda: s_ok
    app_ok.dependency_overrides[get_current_principal] = _non_admin_principal
    with TestClient(app_ok) as client:
        assert (
            client.post(
                "/api/v1/dev/gemini-live/sessions",
                headers=_csrf_headers(client),
                json={"language": "en-IN"},
            ).status_code
            == 403
        )

    app_ok.dependency_overrides[get_current_principal] = _admin_principal
    with TestClient(app_ok) as client:
        assert (
            client.post(
                "/api/v1/dev/gemini-live/sessions",
                headers=_csrf_headers(client),
                json={"language": "fr-FR"},
            ).status_code
            == 422
        )


def test_gemini_live_valid_session_error_categories_cleanup_and_rate_limit() -> None:
    clear_in_memory_rate_limits()
    s_ok = Settings(
        app_env="development",
        redis_url="",
        mfa_encryption_key="test-dev-mfa-key-32-bytes-minimum-val",
        otp_hmac_secret="test-dev-otp-hmac-key-32-bytes-min-val",
        gemini_live_lab_enabled=True,
        gemini_api_key="AIzaSuperSecretPermanentKey",
        gemini_live_lab_max_session_seconds=600,
    )

    exp_time = datetime.now(UTC) + timedelta(seconds=600)
    mock_client = MagicMock()
    mock_client.interactions.create.return_value = SimpleNamespace(id="inter_123")
    mock_client.interactions.auth_tokens.create.return_value = SimpleNamespace(
        auth_token="auth_tokens/ephemeral_tok_abc",
        expires_at=exp_time,
    )

    orig_client_cls = lab_service.genai.Client
    lab_service.genai.Client = MagicMock(return_value=mock_client)
    try:
        app = create_app(s_ok)
        app.dependency_overrides[get_settings] = lambda: s_ok
        app.dependency_overrides[get_current_principal] = _admin_principal

        with TestClient(app) as client:
            r_ok = client.post(
                "/api/v1/dev/gemini-live/sessions",
                headers=_csrf_headers(client),
                json={"language": "hinglish"},
            )
            assert r_ok.status_code == 200
            body = r_ok.json()
            assert body["interaction_id"] == "inter_123"
            assert body["auth_token"] == "auth_tokens/ephemeral_tok_abc"
            assert body["model"] == "gemini-live-1"
            assert body["max_session_seconds"] == 600
            assert "AIzaSuperSecretPermanentKey" not in str(body)

            # Verify official base URL is passed explicitly
            client_kwargs = lab_service.genai.Client.call_args.kwargs
            assert client_kwargs["http_options"]["base_url"] == "https://generativelanguage.googleapis.com"
            assert client_kwargs["api_key"] == "AIzaSuperSecretPermanentKey"

            # Verify store=False and expire_time passed
            call_kwargs = mock_client.interactions.create.call_args.kwargs
            assert call_kwargs["store"] is False
            assert call_kwargs["model"] == "gemini-live-1"
            tok_kwargs = mock_client.interactions.auth_tokens.create.call_args.kwargs
            assert isinstance(tok_kwargs["expire_time"], datetime)

            # Invalid token response -> 502 + best-effort cleanup
            mock_client.interactions.auth_tokens.create.return_value = SimpleNamespace(
                auth_token=None
            )
            r_tok_err = client.post(
                "/api/v1/dev/gemini-live/sessions",
                headers=_csrf_headers(client),
                json={"language": "en-IN"},
            )
            assert r_tok_err.status_code == 502
            assert r_tok_err.json()["code"] == "GEMINI_INVALID_TOKEN_RESPONSE"
            assert mock_client.interactions.cancel.called

            # Provider auth error -> classified 502
            err_401 = RuntimeError("API key not valid")
            setattr(err_401, "status_code", 401)
            mock_client.interactions.create.side_effect = err_401
            r_auth_err = client.post(
                "/api/v1/dev/gemini-live/sessions",
                headers=_csrf_headers(client),
                json={"language": "en-IN"},
            )
            assert r_auth_err.status_code == 502
            assert r_auth_err.json()["code"] == "GEMINI_INVALID_API_KEY"

            # Unsupported model -> classified 502
            err_404 = RuntimeError("model gemini-live-1 not found")
            setattr(err_404, "status_code", 404)
            mock_client.interactions.create.side_effect = err_404
            r_model_err = client.post(
                "/api/v1/dev/gemini-live/sessions",
                headers=_csrf_headers(client),
                json={"language": "en-IN"},
            )
            assert r_model_err.status_code == 502
            assert r_model_err.json()["code"] == "GEMINI_UNSUPPORTED_MODEL"

            # Rate limit kicks in after 10 requests in window
            mock_client.interactions.create.side_effect = None
            mock_client.interactions.auth_tokens.create.return_value = SimpleNamespace(
                auth_token="auth_tokens/ephemeral_tok_abc",
                expires_at=exp_time,
            )
            statuses = [
                client.post(
                    "/api/v1/dev/gemini-live/sessions",
                    headers=_csrf_headers(client),
                    json={"language": "en-IN"},
                ).status_code
                for _ in range(8)
            ]
            assert 429 in statuses
    finally:
        lab_service.genai.Client = orig_client_cls
