"""Strict Pydantic DTOs for consent, readiness, proctoring events, and appeals."""

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

BROWSER_EVENT_TYPES = frozenset(
    {
        "VISIBILITY_HIDDEN",
        "WINDOW_BLUR",
        "FULLSCREEN_EXIT",
        "CAMERA_PERMISSION_DENIED",
        "CAMERA_TRACK_ENDED",
        "MIC_PERMISSION_DENIED",
        "MIC_TRACK_ENDED",
        "NETWORK_OFFLINE",
    }
)
SEB_EVENT_TYPES = frozenset({"SEB_LOCKDOWN_EXIT_ATTEMPT", "SEB_CONFIG_VERIFIED"})
CV_EVENT_TYPES = frozenset(
    {"FACE_ABSENT", "GAZE_AWAY", "MULTIPLE_FACES", "PHONE_LIKE_OBJECT", "AUDIO_ANOMALY"}
)

SOURCE_EVENT_MAP: dict[str, frozenset[str]] = {
    "BROWSER": BROWSER_EVENT_TYPES,
    "SEB": SEB_EVENT_TYPES,
    "CV_MODEL": CV_EVENT_TYPES,
}


class ConsentCreateRequest(BaseModel):
    """Candidate consent notice acceptance."""

    model_config = ConfigDict(extra="forbid")

    notice_version: str = Field(min_length=1, max_length=32)
    purpose_code: str = Field(min_length=2, max_length=64)
    capture_mode: Literal["READINESS_AND_EVENTS_ONLY", "RECORDING_DISABLED_BY_DEFAULT"] = (
        "READINESS_AND_EVENTS_ONLY"
    )


class ConsentResponse(BaseModel):
    """Recorded consent confirmation."""

    id: UUID
    notice_version: str
    purpose_code: str
    capture_mode: str
    accepted_at: datetime


class ProctoringSessionRequest(BaseModel):
    """Device readiness and browser mode metadata."""

    model_config = ConfigDict(extra="forbid")

    camera_state: Literal["READY", "DENIED", "UNAVAILABLE"]
    microphone_state: Literal["READY", "DENIED", "UNAVAILABLE"]
    seb_version: str | None = Field(default=None, max_length=64)


class ProctoringSessionResponse(BaseModel):
    """Server-recorded proctoring session summary."""

    id: UUID
    attempt_id: UUID
    browser_mode: str
    camera_state: str
    microphone_state: str


class ProctoringEventRequest(BaseModel):
    """Allowlisted proctoring event payload (rejects client warning_count/is_cheating)."""

    model_config = ConfigDict(extra="forbid")

    event_type: str = Field(min_length=2, max_length=64)
    source: Literal["BROWSER", "SEB", "CV_MODEL"]
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    client_occurred_at: datetime
    dedupe_key: str | None = Field(default=None, max_length=128)
    metadata: dict[str, Any] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_event_matches_source(self) -> ProctoringEventRequest:
        allowed = SOURCE_EVENT_MAP.get(self.source, frozenset())
        if self.event_type not in allowed:
            raise ValueError(f"event_type {self.event_type!r} is not valid for {self.source}.")
        if len(self.metadata) > 20:
            raise ValueError("metadata cannot exceed 20 keys.")
        return self


class ProctoringEventResponse(BaseModel):
    """Server decision after ingesting a proctoring event."""

    event_id: UUID
    warning_issued: bool
    warning_count: int
    attempt_status: str
    routed_to_review: bool
    warning_message: str | None = None


class CreateAppealRequest(BaseModel):
    """Candidate appeal submission."""

    model_config = ConfigDict(extra="forbid")

    reason: str = Field(min_length=10, max_length=2000)


class AppealResponse(BaseModel):
    """Appeal record response."""

    id: UUID
    attempt_id: UUID
    status: str
    created_at: datetime


class EvidenceUploadResponse(BaseModel):
    """Confirmed evidence upload metadata response (never exposes storage keys)."""

    evidence_id: UUID
    attempt_id: UUID
    event_id: UUID
    evidence_type: str
    storage_status: str
    sha256: str
    content_type: str
    size_bytes: int
    width: int | None = None
    height: int | None = None
    camera_source: str
    duplicate: bool = False
