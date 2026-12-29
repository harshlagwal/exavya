"""Admin-only Gemini Live Lab session creation and status endpoints."""

from fastapi import APIRouter, Depends

from app.common.auth import AuthenticatedPrincipal, require_permissions, verify_csrf
from app.core.config import Settings, get_settings
from app.core.rate_limit import rate_limit
from app.modules.gemini_live_lab import service
from app.modules.gemini_live_lab.schemas import (
    CreateGeminiLiveSessionRequest,
    CreateGeminiLiveSessionResponse,
    GeminiLiveStatusResponse,
)

router = APIRouter(prefix="/dev/gemini-live", tags=["gemini-live-lab"])
require_platform_admin = require_permissions("role:assign")


@router.get(
    "/status",
    response_model=GeminiLiveStatusResponse,
)
async def get_status(
    _principal: AuthenticatedPrincipal = Depends(require_platform_admin),
    settings: Settings = Depends(get_settings),
) -> GeminiLiveStatusResponse:
    """Return safe, non-secret configuration diagnostics for the Gemini Live Lab."""
    return service.get_gemini_live_status(settings)


@router.post(
    "/sessions",
    response_model=CreateGeminiLiveSessionResponse,
    dependencies=[
        Depends(verify_csrf),
        Depends(rate_limit(scope="gemini_live_session", max_requests=10, window_seconds=60)),
    ],
)
async def create_session(
    payload: CreateGeminiLiveSessionRequest,
    _principal: AuthenticatedPrincipal = Depends(require_platform_admin),
    settings: Settings = Depends(get_settings),
) -> CreateGeminiLiveSessionResponse:
    """Create an ephemeral-token-scoped Gemini Live interaction for admin lab testing."""
    return await service.create_gemini_live_session(
        settings=settings,
        language=payload.language,
    )
