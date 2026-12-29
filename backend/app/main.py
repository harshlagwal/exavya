"""FastAPI application factory and ASGI entry point."""

import asyncio
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from redis.asyncio import Redis

from app.api.v1.router import api_v1_router
from app.core.config import Settings, get_settings
from app.core.errors import register_exception_handlers
from app.core.logging import configure_logging
from app.core.middleware import RequestContextMiddleware
from app.db.session import build_async_engine, build_session_factory


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Manage shared DB engine and Redis client across application lifetime."""
    settings: Settings = app.state.settings
    settings.assert_production_safe()
    engine = build_async_engine(settings)
    app.state.db_engine = engine
    app.state.session_factory = build_session_factory(engine)

    redis_client: Redis | None = None
    if settings.redis_url:
        redis_client = Redis.from_url(settings.redis_url, decode_responses=True)
    app.state.redis_client = redis_client

    try:
        yield
    finally:
        if redis_client is not None:
            await redis_client.aclose()
        await engine.dispose()


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the FastAPI modular monolith application."""
    resolved_settings = settings or get_settings()
    configure_logging(resolved_settings.log_level)

    docs_url = "/docs" if resolved_settings.expose_docs else None
    redoc_url = "/redoc" if resolved_settings.expose_docs else None
    openapi_url = "/openapi.json" if resolved_settings.expose_docs else None

    application = FastAPI(
        title=resolved_settings.app_name,
        version="0.1.0",
        docs_url=docs_url,
        redoc_url=redoc_url,
        openapi_url=openapi_url,
        lifespan=lifespan,
    )
    application.state.settings = resolved_settings

    application.add_middleware(RequestContextMiddleware)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-CSRF-Token", "X-Request-ID", "Idempotency-Key"],
    )

    register_exception_handlers(application)
    application.include_router(api_v1_router)
    return application


app = create_app()
