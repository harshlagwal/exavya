"""Background Celery tasks for overdue attempt sweeps and async maintenance."""

import asyncio
from datetime import UTC, datetime

from app.core.config import get_settings
from app.db.session import build_async_engine, build_session_factory
from app.models import ExamAttempt
from app.modules.attempts.service import grade_and_finalize_attempt
from sqlalchemy import select

from workers.celery_app import celery_app


async def _sweep_overdue_attempts_async() -> int:
    settings = get_settings()
    engine = build_async_engine(settings)
    factory = build_session_factory(engine)
    finalized = 0
    try:
        async with factory() as db:
            now = datetime.now(UTC)
            overdue = (
                await db.execute(
                    select(ExamAttempt)
                    .where(
                        ExamAttempt.status == "IN_PROGRESS",
                        ExamAttempt.expires_at <= now,
                    )
                    .limit(100)
                )
            ).scalars().all()
            for attempt in overdue:
                await grade_and_finalize_attempt(
                    db,
                    attempt=attempt,
                    terminal_status="TIMED_OUT",
                    submission_reason="WORKER_TIMEOUT_SWEEP",
                    now=now,
                )
                finalized += 1
    finally:
        await engine.dispose()
    return finalized


@celery_app.task(name="workers.tasks.sweep_overdue_attempts")  # type: ignore[untyped-decorator]
def sweep_overdue_attempts() -> int:
    """Finalize expired IN_PROGRESS attempts as a backup to request-time checks."""
    return asyncio.run(_sweep_overdue_attempts_async())
