"""Pydantic schemas for the isolated Gemini Live Lab."""

from typing import Literal

from pydantic import BaseModel, ConfigDict

GeminiLiveLanguage = Literal["en-IN", "hi-IN", "hinglish"]


class CreateGeminiLiveSessionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    language: GeminiLiveLanguage = "en-IN"


class CreateGeminiLiveSessionResponse(BaseModel):
    interaction_id: str
    auth_token: str
    model: str
    expires_at: str
    max_session_seconds: int


class GeminiLiveStatusResponse(BaseModel):
    enabled: bool
    environment: str
    production_blocked: bool
    api_key_configured: bool
    api_key_source_conflict: bool = False
    model: str
    max_session_seconds: int
    sdk_version: str
    sdk_compatible: bool
    api_version: str = "v1beta"
    base_url_override_detected: bool = False
    available: bool
    message: str
