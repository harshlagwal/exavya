"""Server-side ephemeral token & Live Interaction creation for Gemini Live Lab."""

from __future__ import annotations

import asyncio
import logging
import os
import re
from datetime import UTC, datetime, timedelta
from importlib.metadata import PackageNotFoundError, version
from pathlib import Path
from typing import Any

from dotenv import dotenv_values
from fastapi import status
from google import genai

from app.core.config import BACKEND_DIR, Settings
from app.core.errors import AppError
from app.core.logging import request_id_ctx
from app.modules.gemini_live_lab.instructions import LANGUAGE_CONFIGS
from app.modules.gemini_live_lab.schemas import (
    CreateGeminiLiveSessionResponse,
    GeminiLiveLanguage,
    GeminiLiveStatusResponse,
)

logger = logging.getLogger(__name__)

GEMINI_API_VERSION = "v1beta"
GEMINI_OFFICIAL_BASE_URL = "https://generativelanguage.googleapis.com"

_SECRET_PATTERNS = (
    re.compile(r"(AIza[0-9A-Za-z_\-]{10,})"),
    re.compile(r"(AQ\.[0-9A-Za-z_\-\.]{10,})"),
    re.compile(r"(auth_tokens/[0-9A-Za-z_\-\.]+)"),
    re.compile(r"([?&](?:key|token|auth_token)=)[^&\s'\"]+", re.IGNORECASE),
    re.compile(
        r"((?:x-goog-api-key|authorization)\s*[:=]\s*)(?:Bearer\s+)?[^\s,'\";}]+",
        re.IGNORECASE,
    ),
)


def redact_secrets(text: str, extra_secrets: tuple[str, ...] = ()) -> str:
    """Strip API keys, ephemeral tokens, auth headers, and key query params from text."""
    sanitized = text or ""
    for secret in extra_secrets:
        if secret and len(secret) >= 6:
            sanitized = sanitized.replace(secret, "[REDACTED]")
    for pattern in _SECRET_PATTERNS:
        sanitized = pattern.sub(
            lambda m: (
                (m.group(1) + "[REDACTED]")
                if m.lastindex and m.group(1).endswith(("=", ": ", ":", " "))
                else "[REDACTED]"
            ),
            sanitized,
        )
    return sanitized


def _get_installed_sdk_info() -> tuple[str, bool]:
    try:
        sdk_ver = version("google-genai")
    except PackageNotFoundError:
        sdk_ver = getattr(genai, "__version__", "unknown")
    compatible: bool = False
    try:
        # Lightweight structural check without network call
        from google.genai._gaos import google_genai as gg

        compatible = hasattr(gg, "GeminiNextGenInteractions") and hasattr(
            gg, "GeminiNextGenAuthTokens"
        )
    except Exception:
        compatible = False
    return sdk_ver, compatible


def _detect_env_conflicts() -> tuple[bool, bool]:
    """Detect whether process env vars shadow backend/.env or redirect the Gemini base URL."""
    base_url_override = bool(os.environ.get("GOOGLE_GEMINI_BASE_URL", "").strip())
    proc_gemini_key = os.environ.get("GEMINI_API_KEY", "").strip()
    proc_google_key = os.environ.get("GOOGLE_API_KEY", "").strip()

    dotenv_key = ""
    env_file = Path(BACKEND_DIR) / ".env"
    if env_file.exists():
        try:
            dotenv_key = (dotenv_values(env_file).get("GEMINI_API_KEY") or "").strip()
        except Exception:
            dotenv_key = ""

    key_conflict = bool(
        proc_google_key
        or (proc_gemini_key and dotenv_key and proc_gemini_key != dotenv_key)
    )

    return key_conflict, base_url_override


def get_gemini_live_status(settings: Settings) -> GeminiLiveStatusResponse:
    """Return safe, non-secret runtime configuration status for administrators."""
    sdk_version, sdk_compatible = _get_installed_sdk_info()
    key_conflict, base_url_override = _detect_env_conflicts()
    api_key_configured = bool(settings.gemini_api_key.get_secret_value().strip())
    production_blocked = settings.app_env == "production"

    available = (
        not production_blocked
        and settings.gemini_live_lab_enabled
        and api_key_configured
        and sdk_compatible
    )

    if production_blocked:
        msg = "Gemini Live Lab is disabled in production environments."
    elif not settings.gemini_live_lab_enabled:
        msg = "Gemini Live Lab is disabled (set GEMINI_LIVE_LAB_ENABLED=true in backend/.env)."
    elif not api_key_configured:
        msg = "GEMINI_API_KEY is not configured in the backend environment."
    elif not sdk_compatible:
        msg = f"Installed google-genai SDK ({sdk_version}) does not support Live Interactions."
    elif key_conflict:
        msg = (
            "Ready with warning: a process-level GEMINI_API_KEY or GOOGLE_API_KEY is overriding "
            "backend/.env. Verify the active key in your terminal environment."
        )
    else:
        msg = "Gemini Live Lab is configured and ready for admin testing."

    return GeminiLiveStatusResponse(
        enabled=settings.gemini_live_lab_enabled,
        environment=settings.app_env,
        production_blocked=production_blocked,
        api_key_configured=api_key_configured,
        api_key_source_conflict=key_conflict,
        model=settings.gemini_live_model,
        max_session_seconds=settings.gemini_live_lab_max_session_seconds,
        sdk_version=sdk_version,
        sdk_compatible=sdk_compatible,
        api_version=GEMINI_API_VERSION,
        base_url_override_detected=base_url_override,
        available=available,
        message=msg,
    )


def _extract_http_status(exc: Exception) -> int | None:
    for attr in ("status_code", "code"):
        val = getattr(exc, attr, None)
        if isinstance(val, int) and 100 <= val <= 599:
            return val
    raw = getattr(exc, "raw_response", None) or getattr(exc, "response", None)
    val = getattr(raw, "status_code", None)
    if isinstance(val, int) and 100 <= val <= 599:
        return val
    return None


def _classify_provider_error(
    exc: Exception,
    *,
    stage: str,
    model: str,
    api_key: str,
) -> AppError:
    """Map upstream Google GenAI exceptions into safe, actionable AppErrors."""
    http_status = _extract_http_status(exc)
    raw_msg = redact_secrets(str(exc), (api_key,))
    lower = raw_msg.lower()
    req_id = request_id_ctx.get()

    if isinstance(exc, TimeoutError) or "timeout" in lower or "timed out" in lower:
        code = "GEMINI_PROVIDER_TIMEOUT"
        user_msg = "Gemini Live provider request timed out. Please retry."
        out_status = status.HTTP_504_GATEWAY_TIMEOUT
    elif (
        http_status == 401
        or "api key not valid" in lower
        or "invalid api key" in lower
        or "unauthenticated" in lower
    ):
        code = "GEMINI_INVALID_API_KEY"
        user_msg = (
            "Google rejected the configured GEMINI_API_KEY (401/invalid). "
            "Check backend/.env and ensure no old process-level GEMINI_API_KEY overrides it."
        )
        out_status = status.HTTP_502_BAD_GATEWAY
    elif (
        http_status == 403
        or "permission" in lower
        or "not enabled" in lower
        or "api has not been used" in lower
    ):
        code = "GEMINI_PERMISSION_DENIED"
        user_msg = (
            "Google denied access for this API key or project. Verify the Generative Language API "
            "is enabled and permitted for this key."
        )
        out_status = status.HTTP_502_BAD_GATEWAY
    elif http_status == 404 or (
        "model" in lower and ("not found" in lower or "unsupported" in lower)
    ):
        code = "GEMINI_UNSUPPORTED_MODEL"
        user_msg = (
            f"Configured Gemini Live model '{model}' was not found or is not supported "
            "on this project."
        )
        out_status = status.HTTP_502_BAD_GATEWAY
    elif (
        http_status == 429
        or "quota" in lower
        or "resource_exhausted" in lower
        or "rate limit" in lower
    ):
        code = "GEMINI_RATE_LIMIT"
        user_msg = (
            "Gemini API quota or rate limit exceeded. "
            "Check billing/quota status in Google AI Studio."
        )
        out_status = status.HTTP_429_TOO_MANY_REQUESTS
    elif "billing" in lower:
        code = "GEMINI_BILLING_REQUIRED"
        user_msg = "Gemini API billing limit or account restriction prevented session creation."
        out_status = status.HTTP_502_BAD_GATEWAY
    elif stage == "token":
        code = "GEMINI_TOKEN_CREATION_FAILED"
        user_msg = "Failed to mint an ephemeral Gemini Live auth token for this session."
        out_status = status.HTTP_502_BAD_GATEWAY
    else:
        code = "GEMINI_INTERACTION_CREATION_FAILED"
        user_msg = "Failed to create a Gemini Live interaction session."
        out_status = status.HTTP_502_BAD_GATEWAY

    logger.warning(
        "Gemini Live %s failure: code=%s exc=%s http_status=%s request_id=%s detail=%s",
        stage,
        code,
        type(exc).__name__,
        http_status,
        req_id,
        raw_msg[:300],
    )

    details: dict[str, Any] = {"stage": stage, "category": code}
    if http_status is not None:
        details["provider_status"] = http_status
    return AppError(code=code, message=user_msg, status_code=out_status, details=details)


def _cleanup_interaction_sync(client: Any, interaction_id: str) -> None:
    """Best-effort cleanup for orphaned interactions when token creation fails."""
    try:
        client.interactions.cancel(interaction_id, api_version=GEMINI_API_VERSION)
        return
    except Exception as exc:
        logger.debug("Gemini Live cancel cleanup failed for %s: %s", interaction_id, exc)
    try:
        if hasattr(client.interactions, "delete"):
            client.interactions.delete(interaction_id, api_version=GEMINI_API_VERSION)
    except Exception as exc:
        logger.debug("Gemini Live delete cleanup failed for %s: %s", interaction_id, exc)


def create_interaction_and_token_sync(
    *,
    api_key: str,
    model: str,
    language: GeminiLiveLanguage,
    max_session_seconds: int = 600,
    system_instruction_override: str | None = None,
) -> tuple[str, str, str]:
    cfg = LANGUAGE_CONFIGS[language]
    client: Any = genai.Client(
        api_key=api_key,
        http_options={
            "api_version": GEMINI_API_VERSION,
            "base_url": GEMINI_OFFICIAL_BASE_URL,
        },
    )

    try:
        interaction = client.interactions.create(
            model=model,
            store=False,
            system_instruction=system_instruction_override or cfg.system_instruction,
            generation_config={
                "thinking_level": "low",
                "speech_config": [{"voice": cfg.voice_name, "language": cfg.bcp47_language}],
            },
            api_version=GEMINI_API_VERSION,
        )
    except Exception as exc:
        raise _classify_provider_error(
            exc, stage="interaction", model=model, api_key=api_key
        ) from exc

    interaction_id = getattr(interaction, "id", None)
    if not interaction_id or not isinstance(interaction_id, str):
        raise AppError(
            code="GEMINI_INVALID_INTERACTION_RESPONSE",
            message="Gemini Live provider returned an interaction without a valid ID.",
            status_code=status.HTTP_502_BAD_GATEWAY,
            details={"stage": "interaction"},
        )

    expire_dt = datetime.now(UTC) + timedelta(seconds=max_session_seconds)
    try:
        token_obj = client.interactions.auth_tokens.create(
            interaction_id,
            expire_time=expire_dt,
            api_version=GEMINI_API_VERSION,
        )
    except Exception as exc:
        _cleanup_interaction_sync(client, interaction_id)
        raise _classify_provider_error(exc, stage="token", model=model, api_key=api_key) from exc

    auth_token = (
        getattr(token_obj, "auth_token", None)
        or getattr(token_obj, "token", None)
        or getattr(token_obj, "name", None)
        or (token_obj if isinstance(token_obj, str) else None)
    )
    if not auth_token or not isinstance(auth_token, str) or not auth_token.strip():
        _cleanup_interaction_sync(client, interaction_id)
        raise AppError(
            code="GEMINI_INVALID_TOKEN_RESPONSE",
            message="Gemini Live auth token response did not include a valid ephemeral token.",
            status_code=status.HTTP_502_BAD_GATEWAY,
            details={"stage": "token"},
        )

    expires_at_raw = getattr(token_obj, "expires_at", None)
    if isinstance(expires_at_raw, datetime):
        expires_at = expires_at_raw.astimezone(UTC).isoformat()
    elif isinstance(expires_at_raw, str) and expires_at_raw.strip():
        expires_at = expires_at_raw.strip()
    else:
        expires_at = expire_dt.isoformat()

    return interaction_id, auth_token.strip(), expires_at


async def create_gemini_live_session(
    *,
    settings: Settings,
    language: GeminiLiveLanguage,
) -> CreateGeminiLiveSessionResponse:
    """Validate availability/credentials and create an ephemeral Gemini Live interaction."""
    if settings.app_env == "production":
        raise AppError(
            code="GEMINI_LIVE_LAB_UNAVAILABLE",
            message="Gemini Live Lab is disabled in production.",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    if not settings.gemini_live_lab_enabled:
        raise AppError(
            code="GEMINI_LIVE_LAB_DISABLED",
            message="Gemini Live Lab is currently disabled.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    api_key = settings.gemini_api_key.get_secret_value().strip()
    if not api_key:
        raise AppError(
            code="GEMINI_API_KEY_MISSING",
            message="Server-side Gemini API key is not configured.",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    try:
        interaction_id, auth_token, expires_at = await asyncio.to_thread(
            create_interaction_and_token_sync,
            api_key=api_key,
            model=settings.gemini_live_model,
            language=language,
            max_session_seconds=settings.gemini_live_lab_max_session_seconds,
        )
    except AppError:
        raise
    except Exception as exc:
        raise _classify_provider_error(
            exc,
            stage="interaction",
            model=settings.gemini_live_model,
            api_key=api_key,
        ) from exc

    return CreateGeminiLiveSessionResponse(
        interaction_id=interaction_id,
        auth_token=auth_token,
        model=settings.gemini_live_model,
        expires_at=expires_at,
        max_session_seconds=settings.gemini_live_lab_max_session_seconds,
    )
