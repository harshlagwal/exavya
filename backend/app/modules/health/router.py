"""Liveness and readiness endpoints."""

from typing import Literal

from fastapi import APIRouter, Request, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

router = APIRouter(prefix="/health", tags=["health"])


class LivenessResponse(BaseModel):
    """Process liveness payload."""

    status: Literal["ok"]
    service: str


class DependencyStatus(BaseModel):
    """Readiness state for an external dependency."""

    postgres: Literal["ok", "unavailable"]
    redis: Literal["ok", "unavailable", "not_configured"]


class ReadinessResponse(BaseModel):
    """Service readiness payload."""

    status: Literal["ready", "degraded"]
    dependencies: DependencyStatus


@router.get("/live", response_model=LivenessResponse)
async def liveness(request: Request) -> LivenessResponse:
    """Return process liveness without failing on downstream transient outages."""
    return LivenessResponse(status="ok", service=request.app.title)


@router.get(
    "/ready",
    response_model=ReadinessResponse,
    responses={status.HTTP_503_SERVICE_UNAVAILABLE: {"model": ReadinessResponse}},
)
async def readiness(request: Request) -> ReadinessResponse | JSONResponse:
    """Verify PostgreSQL (and Redis when configured) connectivity."""
    pg_status: Literal["ok", "unavailable"] = "unavailable"
    engine: AsyncEngine | None = getattr(request.app.state, "db_engine", None)
    if engine is not None:
        try:
            async with engine.connect() as conn:
                await conn.execute(text("SELECT 1"))
            pg_status = "ok"
        except Exception:
            pg_status = "unavailable"

    redis_status: Literal["ok", "unavailable", "not_configured"] = "not_configured"
    redis_client = getattr(request.app.state, "redis_client", None)
    if redis_client is not None:
        try:
            await redis_client.ping()
            redis_status = "ok"
        except Exception:
            redis_status = "unavailable"

    is_ready = pg_status == "ok" and redis_status in ("ok", "not_configured")
    payload = ReadinessResponse(
        status="ready" if is_ready else "degraded",
        dependencies=DependencyStatus(postgres=pg_status, redis=redis_status),
    )
    if not is_ready:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content=payload.model_dump(),
        )
    return payload
