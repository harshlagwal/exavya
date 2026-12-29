"""Cross-platform ASGI runner ensuring SelectorEventLoop on Windows for Psycopg 3 async."""

import asyncio
import selectors
import sys

import uvicorn

from app.core.config import get_settings


def main() -> None:
    """Start Uvicorn with SelectorEventLoop on Windows and default loop elsewhere."""
    settings = get_settings()
    config = uvicorn.Config(
        "app.main:app",
        host=settings.api_host,
        port=settings.api_port,
        log_level=settings.log_level.lower(),
    )
    server = uvicorn.Server(config)
    if sys.platform == "win32":
        asyncio.run(
            server.serve(),
            loop_factory=lambda: asyncio.SelectorEventLoop(selectors.SelectSelector()),
        )
    else:
        asyncio.run(server.serve())


if __name__ == "__main__":
    main()
