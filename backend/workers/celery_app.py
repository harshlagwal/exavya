"""Celery worker application configured separately from the FastAPI web process."""

from app.core.config import get_settings
from celery import Celery

settings = get_settings()

celery_app = Celery(
    "assessment_worker",
    broker=settings.celery_broker_url,
    backend=settings.celery_result_backend,
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
)
