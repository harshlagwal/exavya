"""Pydantic schemas for the AI Interview REST & WebSocket API."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class CreateInterviewRequest(BaseModel):
    """Payload to create a new AI interview session."""

    discipline: str = Field(default="General", max_length=64)
    role_title: str | None = Field(default=None, max_length=120)
    language: Literal["en-IN", "hi-IN"] = "en-IN"
    resume_text: str | None = Field(default=None, max_length=12000)
    resume_filename: str | None = Field(default=None, max_length=255)
    consent_accepted: bool = False


class ConsentRequest(BaseModel):
    """Explicit candidate informed-consent payload."""

    consent_accepted: bool = True


class SubmitAnswerRequest(BaseModel):
    """Candidate spoken/typed transcript response for the current question."""

    question_id: UUID
    transcript: str = Field(min_length=1, max_length=8000)
    duration_sec: float = Field(default=0.0, ge=0.0, le=600.0)


class StaffReviewRequest(BaseModel):
    """Staff review notes and optional score override before publishing."""

    staff_feedback: str = Field(min_length=1, max_length=2000)
    final_score: float | None = Field(default=None, ge=0.0, le=10.0)


class PublishInterviewRequest(BaseModel):
    """Staff decision and optional score override to publish interview results."""

    decision: Literal["ACCEPTED", "REJECTED", "HOLD"]
    final_score: float | None = Field(default=None, ge=0.0, le=10.0)
    staff_feedback: str | None = Field(default=None, max_length=2000)


class RubricCategoriesOut(BaseModel):
    """Six-category 0-10 AI evaluation rubric."""

    communication_clarity: float = Field(ge=0.0, le=10.0)
    role_knowledge: float = Field(ge=0.0, le=10.0)
    answer_accuracy: float = Field(ge=0.0, le=10.0)
    project_understanding: float = Field(ge=0.0, le=10.0)
    problem_solving: float = Field(ge=0.0, le=10.0)
    explanation_quality: float = Field(ge=0.0, le=10.0)


class InterviewQuestionOut(BaseModel):
    """One question and optional decrypted candidate transcript."""

    id: UUID
    sequence_number: int
    difficulty_level: Literal["basic", "intermediate", "role-relevant"] = "basic"
    question_text: str
    audio_url: str | None = None
    answer_transcript: str | None = None
    duration_sec: float | None = None
    created_at: datetime


class InterviewReportOut(BaseModel):
    """Advisory AI evaluation rubric with verbatim evidence quotes."""

    score: float
    confidence: float
    categories: RubricCategoriesOut | None = None
    strengths: list[str]
    gaps: list[str]
    evidence_quotes: list[str]
    uncertainty_note: str | None = None
    summary: str


ResumeStatusType = Literal["NONE", "UPLOADED", "PROCESSING", "ANALYSED", "FAILED"]
ResponseIntentType = Literal[
    "INTERVIEW_ANSWER",
    "AUDIO_CHECK",
    "REPEAT_QUESTION",
    "CLARIFICATION_REQUEST",
    "HINT_OR_ANSWER_REQUEST",
    "PASS_QUESTION",
    "EMPTY_OR_UNCLEAR",
]


class ResumeProfileOut(BaseModel):
    """Structured verified resume facts extracted without fabrication."""

    discipline: str
    education: list[str] = Field(default_factory=list)
    skills: list[str] = Field(default_factory=list)
    projects: list[str] = Field(default_factory=list)
    experience: list[str] = Field(default_factory=list)
    summary: str = ""


class InterviewSummaryOut(BaseModel):
    """Compact interview row for candidate & staff lists."""

    id: UUID
    user_id: UUID
    candidate_name: str | None = None
    candidate_email: str | None = None
    discipline: str
    role_title: str | None = None
    language: str
    status: str
    ai_score: float | None = None
    final_score: float | None = None
    staff_decision: str | None = None
    created_at: datetime
    completed_at: datetime | None = None
    published_at: datetime | None = None


class PaginatedInterviewsOut(BaseModel):
    """Paginated interview list response."""

    items: list[InterviewSummaryOut]
    total: int
    limit: int
    offset: int


class InterviewDetailOut(BaseModel):
    """Full interview session state including questions, transcript, and report."""

    id: UUID
    user_id: UUID
    candidate_name: str | None = None
    candidate_email: str | None = None
    discipline: str
    role_title: str | None = None
    language: str
    resume_filename: str | None = None
    resume_status: ResumeStatusType = "NONE"
    resume_profile: ResumeProfileOut | None = None
    consent_accepted: bool = False
    status: str
    error_message: str | None = None
    questions: list[InterviewQuestionOut]
    ai_score: float | None = None
    score_confidence: float | None = None
    evaluation_version: int = 1
    ai_report: InterviewReportOut | None = None
    final_score: float | None = None
    staff_decision: str | None = None
    staff_feedback: str | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    published_at: datetime | None = None
    created_at: datetime


class InterviewStatusOut(BaseModel):
    """Lightweight interview preparation & state polling response."""

    id: UUID
    status: str
    consent_accepted: bool
    resume_filename: str | None = None
    resume_status: ResumeStatusType = "NONE"
    error_message: str | None = None
    question_count: int = 0
    created_at: datetime


class ResumeUploadOut(BaseModel):
    """Response after uploading and analyzing a candidate resume."""

    id: UUID
    status: str
    discipline: str
    resume_filename: str | None = None
    resume_status: ResumeStatusType = "ANALYSED"
    resume_summary: str
    resume_profile: ResumeProfileOut | None = None


class ResumeAnalyzePreviewOut(BaseModel):
    """Stateless extraction preview for setup UI before interview creation."""

    discipline: str
    resume_filename: str
    resume_status: ResumeStatusType
    resume_summary: str
    resume_profile: ResumeProfileOut


class WSTicketOut(BaseModel):
    """Short-lived one-time WebSocket connection ticket."""

    ticket: str
    expires_in_seconds: int


class CompanionPairOut(BaseModel):
    """Single-use 5-minute QR pairing token for Phone Camera Mode."""

    pairing_token: str
    expires_in_seconds: int


class CompanionClaimRequest(BaseModel):
    """Claim a scanned QR pairing token to obtain a WebRTC signalling ticket."""

    pairing_token: str


class CompanionClaimOut(BaseModel):
    """WebRTC signalling session info (contains no permanent auth credentials)."""

    interview_id: UUID
    ws_ticket: str
    ice_servers: list[dict[str, object]]


class NextTurnOut(BaseModel):
    """Response after submitting an answer: next question, non-consuming reply, or report."""

    status: str
    completed: bool
    response_intent: ResponseIntentType = "INTERVIEW_ANSWER"
    consumed_question: bool = True
    assistant_message: str | None = None
    assistant_audio_url: str | None = None
    next_question: InterviewQuestionOut | None = None
    ai_report: InterviewReportOut | None = None


class LiveSessionRequest(BaseModel):
    """Candidate BYOK request to open an ephemeral 5-minute live voice session."""

    gemini_api_key: str = Field(min_length=10, max_length=256)
    language: Literal["en-IN", "hi-IN", "hinglish"] | None = None


class LiveSessionOut(BaseModel):
    """Ephemeral WebRTC session token for EXAVYA Live Voice (never contains raw key)."""

    interaction_id: str
    auth_token: str
    model: str
    expires_at: str
    max_session_seconds: int = 300
    greeting_prompt: str


class LiveTranscriptTurn(BaseModel):
    """One spoken turn captured during a live voice interview."""

    speaker: Literal["user", "model"]
    text: str = Field(min_length=1, max_length=8000)


class CompleteLiveInterviewRequest(BaseModel):
    """Persist live voice transcript and trigger AI evaluation for staff review."""

    turns: list[LiveTranscriptTurn] = Field(default_factory=list, max_length=200)
    termination_reason: Literal["COMPLETED", "TIME_EXPIRED", "PROCTORING_TERMINATED"] = (
        "COMPLETED"
    )
    proctoring_warnings: list[str] = Field(default_factory=list, max_length=20)
    duration_sec: float = Field(default=0.0, ge=0.0, le=600.0)
