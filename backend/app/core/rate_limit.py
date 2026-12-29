"""Rate limiting dependency using Redis with in-memory fallback for tests."""

import logging
import time
from collections import defaultdict
from collections.abc import Awaitable, Callable

from fastapi import Request, status

from app.core.errors import AppError

logger = logging.getLogger(__name__)
_IN_MEMORY_BUCKETS: dict[str, list[float]] = defaultdict(list)


def clear_in_memory_rate_limits() -> None:
    """Reset in-memory rate limit buckets (for unit tests)."""
    _IN_MEMORY_BUCKETS.clear()


async def enforce_rate_limit(
    request: Request,
    *,
    scope: str,
    identifier: str,
    max_requests: int,
    window_seconds: int,
) -> None:
    """Enforce a rate limit bucket keyed by scope and arbitrary identifier (e.g. IP or email)."""
    key = f"rl:{scope}:{identifier}"
    redis_client = getattr(request.app.state, "redis_client", None)

    if redis_client is not None:
        try:
            count = await redis_client.incr(key)
            if count == 1:
                await redis_client.expire(key, window_seconds)
            if count > max_requests:
                raise AppError(
                    code="RATE_LIMITED",
                    message="Too many requests. Please try again later.",
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                )
            return
        except AppError:
            raise
        except Exception:
            logger.warning("Redis rate limiter unavailable; falling back to local bucket")

    now = time.monotonic()
    cutoff = now - window_seconds
    bucket = [ts for ts in _IN_MEMORY_BUCKETS[key] if ts > cutoff]
    if len(bucket) >= max_requests:
        _IN_MEMORY_BUCKETS[key] = bucket
        raise AppError(
            code="RATE_LIMITED",
            message="Too many requests. Please try again later.",
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        )
    bucket.append(now)
    _IN_MEMORY_BUCKETS[key] = bucket


def rate_limit(
    *,
    scope: str,
    max_requests: int,
    window_seconds: int,
) -> Callable[[Request], Awaitable[None]]:
    """Return a FastAPI dependency that enforces per-IP+scope rate limits."""

    async def _dependency(request: Request) -> None:
        client_ip = request.client.host if request.client else "unknown"
        await enforce_rate_limit(
            request,
            scope=scope,
            identifier=client_ip,
            max_requests=max_requests,
            window_seconds=window_seconds,
        )

    return _dependency
