"""Pydantic schemas for audit events and staff role assignment."""

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class AuditEventItem(BaseModel):
    """Read-only audit event summary."""

    id: UUID
    actor_user_id: UUID | None = None
    action: str
    target_type: str
    target_id: str | None = None
    occurred_at: datetime
    request_id: str | None = None
    metadata: dict[str, Any]


class AssignRolesRequest(BaseModel):
    """Admin-only staff role assignment payload."""

    model_config = ConfigDict(extra="forbid")

    roles: list[str] = Field(min_length=1, max_length=5)
