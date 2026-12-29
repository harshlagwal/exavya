"""Structured JSON logging with request-ID correlation and sensitive-field redaction."""

import contextvars
import json
import logging
import sys
from datetime import UTC, datetime
from typing import Any

request_id_ctx: contextvars.ContextVar[str | None] = contextvars.ContextVar(
    "request_id", default=None
)

REDACTED = "[REDACTED]"
SENSITIVE_KEYS = frozenset(
    {
        "password",
        "password_hash",
        "new_password",
        "current_password",
        "token",
        "session_token",
        "token_hash",
        "reset_token",
        "csrf_token",
        "cookie",
        "set-cookie",
        "authorization",
        "secret",
        "mfa_secret",
        "answer_key",
        "correct_option_id",
        "raw_frame",
        "database_url",
        "migration_database_url",
    }
)


def redact_value(value: Any, key: str | None = None) -> Any:
    """Recursively redact sensitive keys in dictionaries and lists."""
    if key is not None and any(s in key.lower() for s in SENSITIVE_KEYS):
        return REDACTED
    if isinstance(value, dict):
        return {str(k): redact_value(v, str(k)) for k, v in value.items()}
    if isinstance(value, list):
        return [redact_value(item) for item in value]
    return value


class RedactingJsonFormatter(logging.Formatter):
    """Format log records as single-line JSON with PII/secret redaction."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.now(UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
            "request_id": request_id_ctx.get(),
        }
        extra_data = getattr(record, "extra_data", None)
        if isinstance(extra_data, dict):
            payload["extra"] = redact_value(extra_data)
        if record.exc_info and record.exc_info[0] is not None:
            payload["exception_type"] = record.exc_info[0].__name__
        return json.dumps(payload, default=str)


def configure_logging(level: str = "INFO") -> None:
    """Configure root logger with structured redacting JSON handler."""
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(RedactingJsonFormatter())

    root = logging.getLogger()
    root.handlers.clear()
    root.addHandler(handler)
    root.setLevel(getattr(logging, level.upper(), logging.INFO))
