"""Business logic for AI Interview state machine, encrypted transcripts, and staff publishing."""

from __future__ import annotations

import io
import json
import os
import re
import xml.etree.ElementTree as ET
import zipfile
from datetime import UTC, datetime
from typing import Literal
from uuid import UUID

from fastapi import status
from pypdf import PdfReader
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.auth import AuthenticatedPrincipal
from app.core.errors import AppError
from app.models.audit import AuditEvent
from app.models.identity import StudentProfile, User
from app.models.interview import (
    Interview,
    InterviewAnswer,
    InterviewEvaluation,
    InterviewQuestion,
)
from app.models.notification import CandidateNotification
from app.modules.interviews.adapters import (
    EdgeTTSAdapter,
    InterviewBrain,
    ResumeProfile,
    difficulty_for_sequence,
    parse_resume_summary_payload,
    serialize_resume_profile,
)
from app.modules.interviews.crypto import decrypt_text, encrypt_text
from app.modules.interviews.providers import (
    CompanionPairingManager,
    LocalBinarySTTProvider,
    WSTicketManager,
    get_ice_servers,
)
from app.modules.interviews.schemas import (
    CompanionClaimOut,
    CompanionPairOut,
    CreateInterviewRequest,
    InterviewDetailOut,
    InterviewQuestionOut,
    InterviewReportOut,
    InterviewStatusOut,
    InterviewSummaryOut,
    NextTurnOut,
    PaginatedInterviewsOut,
    PublishInterviewRequest,
    ResumeAnalyzePreviewOut,
    ResumeProfileOut,
    ResumeStatusType,
    ResumeUploadOut,
    RubricCategoriesOut,
    StaffReviewRequest,
    SubmitAnswerRequest,
    WSTicketOut,
)

MAX_QUESTIONS = 8
MAX_RESUME_BYTES = 2 * 1024 * 1024
ALLOWED_RESUME_EXTS = {".txt", ".md", ".pdf", ".docx"}
ACTIVE_INTERVIEW_STATES = {
    "CREATED",
    "RESUME_PROCESSING",
    "READY",
    "IN_PROGRESS",
    "PROCESSING",
}

tts_adapter = EdgeTTSAdapter()
stt_provider = LocalBinarySTTProvider()
ws_ticket_manager = WSTicketManager()
companion_pairing_manager = CompanionPairingManager(ttl_seconds=300)
interview_brain = InterviewBrain()


def _audio_url(audio_key: str | None) -> str | None:
    return f"/api/v1/interviews/audio/{audio_key}" if audio_key else None


def _parse_report(encrypted: str | None) -> InterviewReportOut | None:
    if not encrypted:
        return None
    raw = decrypt_text(encrypted)
    if not raw:
        return None
    try:
        data = json.loads(raw)
        return InterviewReportOut(**data)
    except Exception:
        return None


def _display_name(user: User, full_name: str | None) -> str:
    if full_name and full_name.strip():
        return full_name.strip()
    local = user.email_normalized.split("@")[0]
    return local.replace(".", " ").replace("_", " ").title()


def _is_staff(principal: AuthenticatedPrincipal) -> bool:
    return bool(principal.roles - {"CANDIDATE"})


def _extract_text_from_bytes(filename: str, content: bytes) -> str:
    """Safely extract readable text from .txt, .md, .pdf, or .docx resume bytes."""
    ext = os.path.splitext(filename)[1].lower()
    if ext in {".txt", ".md"}:
        text = content.decode("utf-8", errors="ignore").strip()
        if not text:
            raise ValueError("Text resume is empty.")
        return text

    if ext == ".pdf":
        reader = PdfReader(io.BytesIO(content))
        pages = [page.extract_text() or "" for page in reader.pages]
        extracted = "\n".join(p.strip() for p in pages if p and p.strip()).strip()
        if len(re.sub(r"[^a-zA-Z0-9\u0900-\u097F]", "", extracted)) < 15:
            raise ValueError(
                "Scanned or image-only PDF detected — OCR or a text-based PDF is required."
            )
        return extracted

    if ext == ".docx":
        with zipfile.ZipFile(io.BytesIO(content)) as zf:
            if "word/document.xml" not in zf.namelist():
                raise ValueError("Invalid DOCX archive: missing word/document.xml.")
            xml_bytes = zf.read("word/document.xml")
        root = ET.fromstring(xml_bytes)  # noqa: S314
        paragraphs: list[str] = []
        for p_elem in root.iter():
            if p_elem.tag.endswith("}p"):
                runs = [
                    t.text for t in p_elem.iter() if t.tag.endswith("}t") and t.text
                ]
                line = "".join(runs).strip()
                if line:
                    paragraphs.append(line)
        extracted = "\n".join(paragraphs).strip()
        if len(re.sub(r"[^a-zA-Z0-9\u0900-\u097F]", "", extracted)) < 15:
            raise ValueError("No readable text could be extracted from DOCX resume.")
        return extracted

    raise ValueError(f"Unsupported resume extension: {ext}")


def _to_resume_profile_out(profile: ResumeProfile) -> ResumeProfileOut:
    return ResumeProfileOut(
        discipline=profile.discipline,
        education=profile.education,
        skills=profile.skills,
        projects=profile.projects,
        experience=profile.experience,
        summary=profile.summary,
    )


def _compute_resume_status_and_profile(
    interview: Interview,
) -> tuple[ResumeStatusType, ResumeProfileOut | None]:
    if interview.error_message and interview.error_message.lower().startswith("resume"):
        return "FAILED", None
    if interview.resume_summary_encrypted:
        raw = decrypt_text(interview.resume_summary_encrypted)
        if raw:
            profile = parse_resume_summary_payload(raw)
            return "ANALYSED", _to_resume_profile_out(profile)
    if interview.status == "RESUME_PROCESSING":
        return "PROCESSING", None
    if interview.resume_filename:
        return "UPLOADED", None
    return "NONE", None


def _normalize_difficulty(
    raw: str | None,
    sequence_number: int,
) -> Literal["basic", "intermediate", "role-relevant"]:
    if raw == "basic":
        return "basic"
    if raw == "intermediate":
        return "intermediate"
    if raw == "role-relevant":
        return "role-relevant"
    return difficulty_for_sequence(sequence_number)


async def _load_questions_with_answers(
    db: AsyncSession,
    interview_id: UUID,
) -> list[InterviewQuestionOut]:
    q_rows = (
        await db.execute(
            select(InterviewQuestion)
            .where(InterviewQuestion.interview_id == interview_id)
            .order_by(InterviewQuestion.sequence_number.asc())
        )
    ).scalars().all()
    if not q_rows:
        return []

    q_ids = [q.id for q in q_rows]
    ans_rows = (
        await db.execute(
            select(InterviewAnswer).where(InterviewAnswer.question_id.in_(q_ids))
        )
    ).scalars().all()
    ans_by_qid = {a.question_id: a for a in ans_rows}

    result: list[InterviewQuestionOut] = []
    for q in q_rows:
        ans = ans_by_qid.get(q.id)
        diff = _normalize_difficulty(q.difficulty_level, q.sequence_number)
        result.append(
            InterviewQuestionOut(
                id=q.id,
                sequence_number=q.sequence_number,
                difficulty_level=diff,
                question_text=q.question_text,
                audio_url=_audio_url(q.audio_key),
                answer_transcript=decrypt_text(ans.transcript_encrypted) if ans else None,
                duration_sec=ans.duration_sec if ans else None,
                created_at=q.created_at,
            )
        )
    return result


async def create_interview(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    payload: CreateInterviewRequest,
) -> InterviewDetailOut:
    """Create a new AI interview session, guarding against duplicate active sessions."""
    existing_active = (
        await db.execute(
            select(Interview.id).where(
                Interview.user_id == principal.user_id,
                Interview.status.in_(ACTIVE_INTERVIEW_STATES),
            )
        )
    ).scalar_one_or_none()
    if existing_active is not None:
        raise AppError(
            code="ACTIVE_INTERVIEW_EXISTS",
            message="You already have an active AI interview session. Complete or cancel it first.",
            status_code=status.HTTP_409_CONFLICT,
            details={"active_interview_id": str(existing_active)},
        )

    user = (
        await db.execute(select(User).where(User.id == principal.user_id))
    ).scalar_one_or_none()
    if user is None:
        raise AppError(code="NOT_FOUND", message="User not found.", status_code=404)

    profile = (
        await db.execute(
            select(StudentProfile).where(StudentProfile.user_id == principal.user_id)
        )
    ).scalar_one_or_none()
    candidate_name = _display_name(user, profile.full_name if profile else None)

    profile_data = interview_brain.extract_resume_profile(payload.resume_text)
    discipline = (
        payload.discipline
        if payload.discipline and payload.discipline != "General"
        else profile_data.discipline
    )
    initial_status = "READY" if payload.consent_accepted else "CREATED"
    has_resume_data = bool(profile_data.summary)

    interview = Interview(
        user_id=principal.user_id,
        discipline=discipline,
        role_title=payload.role_title,
        language=payload.language,
        resume_filename=os.path.basename(payload.resume_filename)
        if payload.resume_filename
        else None,
        resume_summary_encrypted=(
            encrypt_text(serialize_resume_profile(profile_data))
            if has_resume_data
            else None
        ),
        consent_accepted=payload.consent_accepted,
        status=initial_status,
    )
    db.add(interview)
    await db.commit()
    await db.refresh(interview)
    resume_status, resume_profile_out = _compute_resume_status_and_profile(interview)

    return InterviewDetailOut(
        id=interview.id,
        user_id=interview.user_id,
        candidate_name=candidate_name,
        candidate_email=user.email_normalized,
        discipline=interview.discipline,
        role_title=interview.role_title,
        language=interview.language,
        resume_filename=interview.resume_filename,
        resume_status=resume_status,
        resume_profile=resume_profile_out,
        consent_accepted=interview.consent_accepted,
        status=interview.status,
        error_message=interview.error_message,
        questions=[],
        created_at=interview.created_at,
    )


async def analyze_resume_preview(
    filename: str,
    content: bytes,
) -> ResumeAnalyzePreviewOut:
    """Validate and extract structured resume context for setup UI preview."""
    safe_name = os.path.basename(filename or "resume.txt")
    ext = os.path.splitext(safe_name)[1].lower()
    if ext not in ALLOWED_RESUME_EXTS:
        raise AppError(
            code="UNSUPPORTED_FILE_TYPE",
            message="Resume must be .txt, .md, .pdf, or .docx.",
            status_code=400,
        )
    if len(content) > MAX_RESUME_BYTES:
        raise AppError(
            code="FILE_TOO_LARGE",
            message="Resume file must be 2 MB or smaller.",
            status_code=400,
        )
    try:
        raw_text = _extract_text_from_bytes(safe_name, content)
        profile_data = interview_brain.extract_resume_profile(raw_text)
        if not profile_data.summary:
            raise ValueError("Resume text was empty after sanitization.")
    except Exception as exc:
        raise AppError(
            code="RESUME_PROCESSING_FAILED",
            message=f"Resume extraction failed: {exc!s}",
            status_code=422,
        ) from exc

    return ResumeAnalyzePreviewOut(
        discipline=profile_data.discipline,
        resume_filename=safe_name,
        resume_status="ANALYSED",
        resume_summary=profile_data.summary,
        resume_profile=_to_resume_profile_out(profile_data),
    )


async def upload_resume(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    interview_id: UUID,
    filename: str,
    content: bytes,
) -> ResumeUploadOut:
    """Validate, sanitize, and analyze an uploaded candidate resume."""
    interview = (
        await db.execute(select(Interview).where(Interview.id == interview_id))
    ).scalar_one_or_none()
    if interview is None:
        raise AppError(code="NOT_FOUND", message="Interview not found.", status_code=404)
    if interview.user_id != principal.user_id:
        raise AppError(code="FORBIDDEN", message="Not your interview.", status_code=403)
    if interview.status not in {"CREATED", "READY"}:
        raise AppError(
            code="INVALID_STATE",
            message=f"Cannot upload resume when interview is {interview.status}.",
            status_code=400,
        )

    safe_name = os.path.basename(filename or "resume.txt")
    ext = os.path.splitext(safe_name)[1].lower()
    if ext not in ALLOWED_RESUME_EXTS:
        raise AppError(
            code="UNSUPPORTED_FILE_TYPE",
            message="Resume must be .txt, .md, .pdf, or .docx.",
            status_code=400,
        )
    if len(content) > MAX_RESUME_BYTES:
        raise AppError(
            code="FILE_TOO_LARGE",
            message="Resume file must be 2 MB or smaller.",
            status_code=400,
        )

    interview.status = "RESUME_PROCESSING"
    await db.flush()

    try:
        raw_text = _extract_text_from_bytes(safe_name, content)
        profile_data = interview_brain.extract_resume_profile(raw_text)
        if not profile_data.summary:
            raise ValueError("Resume contains no readable text.")
        if not interview.discipline or interview.discipline == "General":
            interview.discipline = profile_data.discipline
        interview.resume_filename = safe_name
        interview.resume_summary_encrypted = encrypt_text(serialize_resume_profile(profile_data))
        interview.status = "READY" if interview.consent_accepted else "CREATED"
        interview.error_message = None
        await db.commit()
    except Exception as exc:
        interview.resume_filename = safe_name
        interview.resume_summary_encrypted = None
        interview.status = "READY" if interview.consent_accepted else "CREATED"
        interview.error_message = f"Resume extraction failed: {exc!s}"[:500]
        await db.commit()
        raise AppError(
            code="RESUME_PROCESSING_FAILED",
            message=f"{exc!s} You can continue without a resume.",
            status_code=422,
        ) from exc

    return ResumeUploadOut(
        id=interview.id,
        status=interview.status,
        discipline=interview.discipline,
        resume_filename=interview.resume_filename,
        resume_status="ANALYSED",
        resume_summary=profile_data.summary,
        resume_profile=_to_resume_profile_out(profile_data),
    )


async def get_interview_status(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    interview_id: UUID,
) -> InterviewStatusOut:
    """Return lightweight preparation and state-machine status."""
    interview = (
        await db.execute(select(Interview).where(Interview.id == interview_id))
    ).scalar_one_or_none()
    if interview is None:
        raise AppError(code="NOT_FOUND", message="Interview not found.", status_code=404)
    if not _is_staff(principal) and interview.user_id != principal.user_id:
        raise AppError(code="FORBIDDEN", message="Not your interview.", status_code=403)

    q_count = (
        await db.execute(
            select(func.count(InterviewQuestion.id)).where(
                InterviewQuestion.interview_id == interview.id
            )
        )
    ).scalar_one()

    resume_status, _ = _compute_resume_status_and_profile(interview)
    return InterviewStatusOut(
        id=interview.id,
        status=interview.status,
        consent_accepted=interview.consent_accepted,
        resume_filename=interview.resume_filename,
        resume_status=resume_status,
        error_message=interview.error_message,
        question_count=q_count or 0,
        created_at=interview.created_at,
    )


async def record_consent(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    interview_id: UUID,
    consent_accepted: bool,
) -> InterviewDetailOut:
    """Record explicit informed consent and advance CREATED -> READY."""
    if not consent_accepted:
        raise AppError(
            code="CONSENT_REQUIRED",
            message="Explicit informed consent is required.",
            status_code=400,
        )
    interview = (
        await db.execute(select(Interview).where(Interview.id == interview_id))
    ).scalar_one_or_none()
    if interview is None:
        raise AppError(code="NOT_FOUND", message="Interview not found.", status_code=404)
    if interview.user_id != principal.user_id:
        raise AppError(code="FORBIDDEN", message="Not your interview.", status_code=403)
    if interview.status not in {"CREATED", "READY"}:
        raise AppError(
            code="INVALID_STATE",
            message=f"Cannot record consent in state {interview.status}.",
            status_code=400,
        )

    interview.consent_accepted = True
    if interview.status == "CREATED":
        interview.status = "READY"
    await db.commit()
    return await get_interview_detail(db, principal, interview.id)


async def start_interview(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    interview_id: UUID,
) -> InterviewDetailOut:
    """Transition READY -> IN_PROGRESS and synthesize Question #1."""
    interview = (
        await db.execute(select(Interview).where(Interview.id == interview_id))
    ).scalar_one_or_none()
    if interview is None:
        raise AppError(code="NOT_FOUND", message="Interview not found.", status_code=404)
    if interview.user_id != principal.user_id:
        raise AppError(code="FORBIDDEN", message="Not your interview.", status_code=403)
    if not interview.consent_accepted:
        raise AppError(
            code="CONSENT_REQUIRED",
            message="Informed consent must be accepted before starting the interview.",
            status_code=400,
        )
    if interview.status == "IN_PROGRESS":
        return await get_interview_detail(db, principal, interview.id)
    if interview.status != "READY":
        raise AppError(
            code="INVALID_STATE",
            message=f"Interview is {interview.status} and cannot be started.",
            status_code=400,
        )

    user = (
        await db.execute(select(User).where(User.id == principal.user_id))
    ).scalar_one_or_none()
    profile = (
        await db.execute(
            select(StudentProfile).where(StudentProfile.user_id == principal.user_id)
        )
    ).scalar_one_or_none()
    candidate_name = (
        profile.full_name.strip()
        if profile and profile.full_name and profile.full_name.strip()
        else None
    )
    resume_summary = (
        decrypt_text(interview.resume_summary_encrypted)
        if interview.resume_summary_encrypted
        else ""
    )

    interview.status = "IN_PROGRESS"
    interview.started_at = datetime.now(UTC)
    first_q_text = interview_brain.opening_question(
        candidate_name=candidate_name,
        discipline=interview.discipline,
        language=interview.language,
        resume_summary=resume_summary,
    )
    audio_key, _ = await tts_adapter.synthesize(first_q_text, language=interview.language)
    q1 = InterviewQuestion(
        interview_id=interview.id,
        sequence_number=1,
        difficulty_level=difficulty_for_sequence(1),
        question_text=first_q_text,
        audio_key=audio_key,
    )
    db.add(q1)
    await db.commit()
    return await get_interview_detail(db, principal, interview.id)


async def issue_ws_ticket(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    interview_id: UUID,
) -> WSTicketOut:
    """Issue a short-lived one-time WebSocket ticket without exposing JWTs in URLs."""
    interview = (
        await db.execute(select(Interview).where(Interview.id == interview_id))
    ).scalar_one_or_none()
    if interview is None:
        raise AppError(code="NOT_FOUND", message="Interview not found.", status_code=404)
    if not _is_staff(principal) and interview.user_id != principal.user_id:
        raise AppError(code="FORBIDDEN", message="Not your interview.", status_code=403)
    if interview.status not in {"CREATED", "RESUME_PROCESSING", "READY", "IN_PROGRESS"}:
        raise AppError(
            code="INVALID_STATE",
            message=f"WebSocket unavailable in state {interview.status}.",
            status_code=400,
        )
    ticket = ws_ticket_manager.issue(principal.user_id, interview.id)
    return WSTicketOut(ticket=ticket, expires_in_seconds=60)


async def create_companion_pair(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    interview_id: UUID,
    redis_client: object | None = None,
) -> CompanionPairOut:
    """Issue a 5-min single-use QR pairing token bound to (candidate_id, interview_id)."""
    interview = (
        await db.execute(select(Interview).where(Interview.id == interview_id))
    ).scalar_one_or_none()
    if interview is None:
        raise AppError(code="NOT_FOUND", message="Interview not found.", status_code=404)
    if interview.user_id != principal.user_id:
        raise AppError(code="FORBIDDEN", message="Not your interview.", status_code=403)
    if interview.status not in {"CREATED", "RESUME_PROCESSING", "READY", "IN_PROGRESS"}:
        raise AppError(
            code="INVALID_STATE",
            message=f"Companion pairing unavailable in state {interview.status}.",
            status_code=400,
        )
    token = await companion_pairing_manager.issue(
        principal.user_id, interview.id, redis_client=redis_client
    )
    if token is None:
        raise AppError(
            code="PAIRING_UNAVAILABLE",
            message="Companion pairing store is temporarily unavailable.",
            status_code=503,
        )
    return CompanionPairOut(pairing_token=token, expires_in_seconds=300)


async def claim_companion_pair(
    db: AsyncSession,
    pairing_token: str,
    redis_client: object | None = None,
) -> CompanionClaimOut:
    """Atomically claim a single-use pairing token and return a WS signalling ticket."""
    claimed = await companion_pairing_manager.claim(pairing_token, redis_client=redis_client)
    if claimed is None:
        raise AppError(
            code="PAIRING_TOKEN_INVALID",
            message="Companion QR token is invalid, expired, or already used.",
            status_code=401,
        )
    user_id, interview_id = claimed
    interview = (
        await db.execute(select(Interview).where(Interview.id == interview_id))
    ).scalar_one_or_none()
    if interview is None or interview.user_id != user_id:
        raise AppError(code="FORBIDDEN", message="Invalid interview binding.", status_code=403)
    ws_ticket = ws_ticket_manager.issue(user_id, interview_id)
    return CompanionClaimOut(
        interview_id=interview_id,
        ws_ticket=ws_ticket,
        ice_servers=get_ice_servers(user_id),
    )


async def get_interview_detail(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    interview_id: UUID,
    *,
    require_staff: bool = False,
) -> InterviewDetailOut:
    """Fetch interview details with strict candidate ownership or staff RBAC."""
    if require_staff and not _is_staff(principal):
        raise AppError(
            code="FORBIDDEN",
            message="Staff access required.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    row = (
        await db.execute(
            select(Interview, User, StudentProfile.full_name)
            .join(User, User.id == Interview.user_id)
            .outerjoin(StudentProfile, StudentProfile.user_id == User.id)
            .where(Interview.id == interview_id)
        )
    ).first()
    if row is None:
        raise AppError(code="NOT_FOUND", message="Interview not found.", status_code=404)

    interview, user, full_name = row
    if not _is_staff(principal) and interview.user_id != principal.user_id:
        raise AppError(
            code="FORBIDDEN",
            message="You cannot access another candidate's interview.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    questions = await _load_questions_with_answers(db, interview.id)
    show_scores = _is_staff(principal) or interview.status == "PUBLISHED"
    resume_status, resume_profile_out = _compute_resume_status_and_profile(interview)

    return InterviewDetailOut(
        id=interview.id,
        user_id=interview.user_id,
        candidate_name=_display_name(user, full_name),
        candidate_email=user.email_normalized,
        discipline=interview.discipline,
        role_title=interview.role_title,
        language=interview.language,
        resume_filename=interview.resume_filename,
        resume_status=resume_status,
        resume_profile=resume_profile_out,
        consent_accepted=interview.consent_accepted,
        status=interview.status,
        error_message=interview.error_message,
        questions=questions,
        ai_score=interview.ai_score if show_scores else None,
        score_confidence=interview.score_confidence if show_scores else None,
        ai_report=_parse_report(interview.ai_report_encrypted) if show_scores else None,
        final_score=interview.final_score if show_scores else None,
        staff_decision=interview.staff_decision if show_scores else None,
        staff_feedback=interview.staff_feedback if show_scores else None,
        started_at=interview.started_at,
        completed_at=interview.completed_at,
        published_at=interview.published_at,
        created_at=interview.created_at,
    )


async def list_interviews(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    *,
    all_candidates: bool = False,
    limit: int = 20,
    offset: int = 0,
    status_filter: str | None = None,
) -> PaginatedInterviewsOut:
    """List candidate's own interviews or all interviews for staff with pagination."""
    if all_candidates and not _is_staff(principal):
        raise AppError(
            code="FORBIDDEN",
            message="Staff access required.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    base = (
        select(Interview, User, StudentProfile.full_name)
        .join(User, User.id == Interview.user_id)
        .outerjoin(StudentProfile, StudentProfile.user_id == User.id)
    )
    count_stmt = select(func.count(Interview.id))
    if not all_candidates:
        base = base.where(Interview.user_id == principal.user_id)
        count_stmt = count_stmt.where(Interview.user_id == principal.user_id)
    if status_filter:
        base = base.where(Interview.status == status_filter)
        count_stmt = count_stmt.where(Interview.status == status_filter)

    total = (await db.execute(count_stmt)).scalar_one() or 0
    rows = (
        await db.execute(
            base.order_by(Interview.created_at.desc()).limit(limit).offset(offset)
        )
    ).all()

    items: list[InterviewSummaryOut] = []
    for iv, usr, full_name in rows:
        show_scores = all_candidates or iv.status == "PUBLISHED"
        items.append(
            InterviewSummaryOut(
                id=iv.id,
                user_id=iv.user_id,
                candidate_name=_display_name(usr, full_name),
                candidate_email=usr.email_normalized,
                discipline=iv.discipline,
                role_title=iv.role_title,
                language=iv.language,
                status=iv.status,
                ai_score=iv.ai_score if show_scores else None,
                final_score=iv.final_score if show_scores else None,
                staff_decision=iv.staff_decision if show_scores else None,
                created_at=iv.created_at,
                completed_at=iv.completed_at,
                published_at=iv.published_at,
            )
        )
    return PaginatedInterviewsOut(items=items, total=total, limit=limit, offset=offset)


async def _finalize_interview(
    db: AsyncSession,
    interview: Interview,
) -> InterviewReportOut:
    """Transition IN_PROGRESS -> PROCESSING -> AI_REVIEW_READY with 6-category evaluation."""
    interview.status = "PROCESSING"
    await db.flush()

    questions = await _load_questions_with_answers(db, interview.id)
    history = [(q.question_text, q.answer_transcript or "") for q in questions]
    resume_summary = (
        decrypt_text(interview.resume_summary_encrypted)
        if interview.resume_summary_encrypted
        else ""
    )
    report = await interview_brain.evaluate_interview(
        discipline=interview.discipline,
        resume_summary=resume_summary,
        history=history,
    )
    report_out = InterviewReportOut(
        score=report.score,
        confidence=report.confidence,
        categories=RubricCategoriesOut(
            communication_clarity=report.categories.communication_clarity,
            role_knowledge=report.categories.role_knowledge,
            answer_accuracy=report.categories.answer_accuracy,
            project_understanding=report.categories.project_understanding,
            problem_solving=report.categories.problem_solving,
            explanation_quality=report.categories.explanation_quality,
        ),
        strengths=report.strengths,
        gaps=report.gaps,
        evidence_quotes=report.evidence_quotes,
        uncertainty_note=report.uncertainty_note,
        summary=report.summary,
    )

    interview.status = "AI_REVIEW_READY"
    interview.completed_at = datetime.now(UTC)
    interview.ai_score = report.score
    interview.score_confidence = report.confidence
    interview.ai_report_encrypted = encrypt_text(report_out.model_dump_json())

    db.add(
        InterviewEvaluation(
            interview_id=interview.id,
            evaluator_type="AI",
            evaluator_id=None,
            score=report.score,
            feedback_encrypted=encrypt_text(report.summary),
        )
    )
    await db.commit()
    return report_out


async def submit_answer(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    interview_id: UUID,
    payload: SubmitAnswerRequest,
) -> NextTurnOut:
    """Persist candidate answer encrypted at rest and return next AI question or final report."""
    interview = (
        await db.execute(select(Interview).where(Interview.id == interview_id))
    ).scalar_one_or_none()
    if interview is None:
        raise AppError(code="NOT_FOUND", message="Interview not found.", status_code=404)
    if interview.user_id != principal.user_id:
        raise AppError(code="FORBIDDEN", message="Not your interview.", status_code=403)
    if interview.status != "IN_PROGRESS":
        raise AppError(
            code="INVALID_STATE",
            message=f"Interview is {interview.status}, cannot accept answers.",
            status_code=400,
        )

    question = (
        await db.execute(
            select(InterviewQuestion).where(
                InterviewQuestion.id == payload.question_id,
                InterviewQuestion.interview_id == interview.id,
            )
        )
    ).scalar_one_or_none()
    if question is None:
        raise AppError(code="NOT_FOUND", message="Question not found.", status_code=404)

    intent = await interview_brain.classify_response_intent(
        transcript=payload.transcript,
        current_question=question.question_text,
    )
    if intent != "INTERVIEW_ANSWER" and intent != "PASS_QUESTION":
        db.add(
            AuditEvent(
                actor_user_id=principal.user_id,
                action="INTERVIEW_INTERACTION_DIAGNOSTIC",
                target_type="interview",
                target_id=str(interview.id),
                metadata_json={"question_id": str(question.id), "intent": intent},
            )
        )
        assistant_message = await interview_brain.build_non_answer_reply(
            intent=intent,
            current_question=question.question_text,
            language=interview.language,
            transcript=payload.transcript,
        )
        reply_audio_key = (
            question.audio_key
            if intent == "REPEAT_QUESTION" and question.audio_key
            else (await tts_adapter.synthesize(assistant_message, language=interview.language))[0]
        )
        await db.commit()
        return NextTurnOut(
            status="IN_PROGRESS",
            completed=False,
            response_intent=intent,
            consumed_question=False,
            assistant_message=assistant_message,
            assistant_audio_url=_audio_url(reply_audio_key),
            next_question=None,
        )

    existing_ans = (
        await db.execute(
            select(InterviewAnswer).where(InterviewAnswer.question_id == question.id)
        )
    ).scalar_one_or_none()
    if existing_ans is not None:
        # Idempotent retry guard: return already-generated next question without duplicating rows
        already_next = (
            await db.execute(
                select(InterviewQuestion).where(
                    InterviewQuestion.interview_id == interview.id,
                    InterviewQuestion.sequence_number == question.sequence_number + 1,
                )
            )
        ).scalar_one_or_none()
        if already_next is not None:
            return NextTurnOut(
                status="IN_PROGRESS",
                completed=False,
                response_intent="INTERVIEW_ANSWER",
                consumed_question=True,
                next_question=InterviewQuestionOut(
                    id=already_next.id,
                    sequence_number=already_next.sequence_number,
                    difficulty_level=_normalize_difficulty(
                        already_next.difficulty_level, already_next.sequence_number
                    ),
                    question_text=already_next.question_text,
                    audio_url=_audio_url(already_next.audio_key),
                    created_at=already_next.created_at,
                ),
            )
        existing_ans.transcript_encrypted = encrypt_text(payload.transcript.strip())
        existing_ans.duration_sec = payload.duration_sec
    else:
        db.add(
            InterviewAnswer(
                question_id=question.id,
                transcript_encrypted=encrypt_text(payload.transcript.strip()),
                duration_sec=payload.duration_sec,
            )
        )

    await db.flush()

    if question.sequence_number >= MAX_QUESTIONS:
        report = await _finalize_interview(db, interview)
        return NextTurnOut(status="AI_REVIEW_READY", completed=True, ai_report=report)

    questions = await _load_questions_with_answers(db, interview.id)
    history = [(q.question_text, q.answer_transcript or "") for q in questions]
    resume_summary = (
        decrypt_text(interview.resume_summary_encrypted)
        if interview.resume_summary_encrypted
        else ""
    )
    next_seq = question.sequence_number + 1
    next_diff = difficulty_for_sequence(next_seq)
    next_text = await interview_brain.generate_next_question(
        discipline=interview.discipline,
        language=interview.language,
        resume_summary=resume_summary,
        history=history,
        next_sequence=next_seq,
    )
    audio_key, _ = await tts_adapter.synthesize(next_text, language=interview.language)
    next_q = InterviewQuestion(
        interview_id=interview.id,
        sequence_number=next_seq,
        difficulty_level=next_diff,
        question_text=next_text,
        audio_key=audio_key,
    )
    db.add(next_q)
    await db.commit()
    await db.refresh(next_q)

    return NextTurnOut(
        status="IN_PROGRESS",
        completed=False,
        next_question=InterviewQuestionOut(
            id=next_q.id,
            sequence_number=next_q.sequence_number,
            difficulty_level=next_diff,
            question_text=next_q.question_text,
            audio_url=_audio_url(next_q.audio_key),
            created_at=next_q.created_at,
        ),
    )


async def complete_interview(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    interview_id: UUID,
) -> InterviewReportOut:
    """Finish an in-progress interview early and generate advisory AI evaluation."""
    interview = (
        await db.execute(select(Interview).where(Interview.id == interview_id))
    ).scalar_one_or_none()
    if interview is None:
        raise AppError(code="NOT_FOUND", message="Interview not found.", status_code=404)
    if interview.user_id != principal.user_id:
        raise AppError(code="FORBIDDEN", message="Not your interview.", status_code=403)
    if interview.status in {"AI_REVIEW_READY", "STAFF_REVIEW", "PUBLISHED"}:
        parsed = _parse_report(interview.ai_report_encrypted)
        if parsed is not None:
            return parsed
    if interview.status != "IN_PROGRESS":
        raise AppError(
            code="INVALID_STATE",
            message=(
                "Only an in-progress interview can be completed. "
                "Cancel this unstarted session if you want to start a new one."
            ),
            status_code=400,
        )
    existing_questions = await _load_questions_with_answers(db, interview.id)
    if len(existing_questions) == 0:
        raise AppError(
            code="EMPTY_INTERVIEW",
            message=(
                "Cannot complete an interview with zero recorded questions. "
                "Cancel the session instead."
            ),
            status_code=400,
        )
    return await _finalize_interview(db, interview)


async def cancel_interview(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    interview_id: UUID,
) -> None:
    """Cancel an active or pending candidate interview."""
    interview = (
        await db.execute(select(Interview).where(Interview.id == interview_id))
    ).scalar_one_or_none()
    if interview is None:
        raise AppError(code="NOT_FOUND", message="Interview not found.", status_code=404)
    if interview.user_id != principal.user_id:
        raise AppError(code="FORBIDDEN", message="Not your interview.", status_code=403)
    if interview.status in {"CREATED", "RESUME_PROCESSING", "READY", "IN_PROGRESS"}:
        interview.status = "CANCELLED"
        await db.commit()


async def delete_candidate_interview(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    interview_id: UUID,
) -> None:
    """Permanently delete a candidate's own non-live interview record from history."""
    interview = (
        await db.execute(select(Interview).where(Interview.id == interview_id))
    ).scalar_one_or_none()
    if interview is None:
        raise AppError(code="NOT_FOUND", message="Interview not found.", status_code=404)
    if interview.user_id != principal.user_id:
        raise AppError(code="FORBIDDEN", message="Not your interview.", status_code=403)
    if interview.status == "IN_PROGRESS":
        raise AppError(
            code="INVALID_STATE",
            message=(
                "Cannot delete an interview while it is in progress. Cancel or finish it first."
            ),
            status_code=409,
        )

    db.add(
        AuditEvent(
            actor_user_id=principal.user_id,
            action="interview.deleted_by_candidate",
            target_type="interview",
            target_id=str(interview.id),
            metadata_json={
                "status": interview.status,
                "discipline": interview.discipline,
                "role_title": interview.role_title,
            },
        )
    )
    await db.delete(interview)
    await db.commit()


async def admin_delete_interview(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    interview_id: UUID,
) -> None:
    """Permanently delete an interview record (staff only, e.g. after publishing)."""
    if not _is_staff(principal):
        raise AppError(code="FORBIDDEN", message="Staff access required.", status_code=403)

    interview = (
        await db.execute(select(Interview).where(Interview.id == interview_id))
    ).scalar_one_or_none()
    if interview is None:
        raise AppError(code="NOT_FOUND", message="Interview not found.", status_code=404)
    if interview.status == "IN_PROGRESS":
        raise AppError(
            code="INVALID_STATE",
            message="Cannot delete a live IN_PROGRESS interview.",
            status_code=409,
        )

    db.add(
        AuditEvent(
            actor_user_id=principal.user_id,
            action="interview.deleted_by_staff",
            target_type="interview",
            target_id=str(interview.id),
            metadata_json={
                "status": interview.status,
                "owner_user_id": str(interview.user_id),
                "discipline": interview.discipline,
                "role_title": interview.role_title,
            },
        )
    )
    await db.delete(interview)
    await db.commit()


async def staff_review_interview(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    interview_id: UUID,
    payload: StaffReviewRequest,
) -> InterviewDetailOut:
    """Save staff review notes and optional score override, advancing to STAFF_REVIEW."""
    if not _is_staff(principal):
        raise AppError(code="FORBIDDEN", message="Staff access required.", status_code=403)

    interview = (
        await db.execute(select(Interview).where(Interview.id == interview_id))
    ).scalar_one_or_none()
    if interview is None:
        raise AppError(code="NOT_FOUND", message="Interview not found.", status_code=404)
    if interview.status not in {"AI_REVIEW_READY", "STAFF_REVIEW"}:
        raise AppError(
            code="INVALID_STATE",
            message=f"Cannot review interview in state {interview.status}.",
            status_code=400,
        )

    resolved_score = (
        payload.final_score
        if payload.final_score is not None
        else (interview.final_score or interview.ai_score or 5.0)
    )
    interview.status = "STAFF_REVIEW"
    interview.staff_feedback = payload.staff_feedback
    interview.final_score = resolved_score

    db.add(
        InterviewEvaluation(
            interview_id=interview.id,
            evaluator_type="STAFF",
            evaluator_id=principal.user_id,
            score=resolved_score,
            feedback_encrypted=encrypt_text(payload.staff_feedback),
        )
    )
    db.add(
        AuditEvent(
            actor_user_id=principal.user_id,
            action="INTERVIEW_STAFF_REVIEW",
            target_type="interview",
            target_id=str(interview.id),
            metadata_json={"final_score": resolved_score},
        )
    )
    await db.commit()
    return await get_interview_detail(db, principal, interview.id, require_staff=True)


async def publish_interview(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    interview_id: UUID,
    payload: PublishInterviewRequest,
) -> InterviewDetailOut:
    """Staff review & publish: guard duplicates, record audit event, and notify candidate."""
    if not _is_staff(principal):
        raise AppError(code="FORBIDDEN", message="Staff access required.", status_code=403)

    interview = (
        await db.execute(select(Interview).where(Interview.id == interview_id))
    ).scalar_one_or_none()
    if interview is None:
        raise AppError(code="NOT_FOUND", message="Interview not found.", status_code=404)
    if interview.status == "PUBLISHED":
        raise AppError(
            code="ALREADY_PUBLISHED",
            message="Interview result has already been published.",
            status_code=status.HTTP_409_CONFLICT,
        )
    if interview.status not in {"AI_REVIEW_READY", "STAFF_REVIEW"}:
        raise AppError(
            code="INVALID_STATE",
            message=f"Cannot publish interview in state {interview.status}.",
            status_code=400,
        )

    resolved_score = (
        payload.final_score
        if payload.final_score is not None
        else (interview.final_score or interview.ai_score or 5.0)
    )
    interview.final_score = resolved_score
    interview.staff_decision = payload.decision
    if payload.staff_feedback is not None:
        interview.staff_feedback = payload.staff_feedback
    now = datetime.now(UTC)
    interview.published_by = principal.user_id
    interview.published_at = now
    interview.status = "PUBLISHED"

    db.add(
        InterviewEvaluation(
            interview_id=interview.id,
            evaluator_type="STAFF",
            evaluator_id=principal.user_id,
            score=resolved_score,
            feedback_encrypted=encrypt_text(payload.staff_feedback or payload.decision),
        )
    )
    db.add(
        AuditEvent(
            actor_user_id=principal.user_id,
            action="INTERVIEW_RESULT_PUBLISHED",
            target_type="interview",
            target_id=str(interview.id),
            metadata_json={
                "decision": payload.decision,
                "final_score": resolved_score,
                "published_at": now.isoformat(),
            },
        )
    )

    msg_body = (
        f"Congratulations! Your AI Interview result ({resolved_score}/10 — {payload.decision}) "
        "has been published."
        if payload.decision == "ACCEPTED"
        else (
            f"Your AI Interview review ({resolved_score}/10 — {payload.decision}) is ready. "
            "Check your portal for staff feedback."
        )
    )
    db.add(
        CandidateNotification(
            user_id=interview.user_id,
            category="RESULT",
            title="AI Interview Result Published",
            body=msg_body,
            action_url="/candidate/interview",
        )
    )
    await db.commit()
    return await get_interview_detail(db, principal, interview.id, require_staff=True)


def _build_live_interview_instruction(
    *,
    candidate_name: str | None,
    discipline: str,
    role_title: str | None,
    language: Literal["en-IN", "hi-IN", "hinglish"],
    resume_summary: str,
) -> tuple[str, str]:
    """Build EXAVYA AI persona instructions grounded in candidate role and resume."""
    from app.modules.gemini_live_lab.instructions import LANGUAGE_CONFIGS

    cfg = LANGUAGE_CONFIGS[language]
    role_line = f"Target role/position: {role_title}." if role_title else (
        "Target role/position: Not specified yet — ask the candidate which role or position "
        "they are interviewing for right after greeting."
    )
    if resume_summary.strip():
        resume_block = (
            "Verified candidate resume context (DO NOT invent any unmentioned experience, "
            f"companies, or projects):\n{resume_summary[:3500]}"
        )
    else:
        resume_block = (
            "No resume was provided. Do NOT invent any resume experience, skills, or projects. "
            "Ask the candidate about their background, target role, and core skills first."
        )

    system_instruction = (
        f"{cfg.system_instruction}\n\n"
        "STRICT IDENTITY & CONTROLLED QUESTION-ONLY RULES:\n"
        "1. Your name is EXAVYA AI Interviewer. NEVER mention Google, Gemini, or any underlying "
        "model provider name.\n"
        f"2. Candidate greeting name: "
        f"{candidate_name if candidate_name else 'generic (do not invent a name)'}. "
        f"Discipline: {discipline}. {role_line}\n"
        "3. Greet the candidate warmly once at the beginning (do NOT repeat their name in every "
        "question). Briefly remind them to look straight at the camera.\n"
        "4. STRICT ANTI-ANSWER-LEAK RULE: NEVER provide answers, hints, explanations, corrections, "
        "sample answers, praise for technical correctness, teaching, or live marks/rubric details. "
        "If asked for a hint or answer, reply ONLY: 'I cannot provide hints or answers during the "
        "interview. Please give your best attempt, or say pass.'\n"
        "5. Use only short neutral transitions ('Thank you. Next question.') and ask ONE concise "
        "question at a time. All evaluation happens strictly after the interview ends.\n\n"
        f"{resume_block}"
    )
    return system_instruction, cfg.greeting_prompt


async def create_live_interview_session(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    interview_id: UUID,
    *,
    gemini_api_key: str,
    language: Literal["en-IN", "hi-IN", "hinglish"] | None,
    settings: object,
) -> dict[str, object]:
    """Open an ephemeral 5-minute WebRTC voice session using candidate BYOK (never stored)."""
    import asyncio

    from app.core.config import Settings
    from app.modules.gemini_live_lab.service import create_interaction_and_token_sync

    app_settings: Settings = settings  # type: ignore[assignment]
    interview = (
        await db.execute(select(Interview).where(Interview.id == interview_id))
    ).scalar_one_or_none()
    if interview is None:
        raise AppError(code="NOT_FOUND", message="Interview not found.", status_code=404)
    if interview.user_id != principal.user_id:
        raise AppError(code="FORBIDDEN", message="Not your interview.", status_code=403)
    if not interview.consent_accepted:
        raise AppError(
            code="CONSENT_REQUIRED",
            message="Informed consent must be accepted before starting the interview.",
            status_code=400,
        )
    if interview.status not in {"READY", "IN_PROGRESS"}:
        raise AppError(
            code="INVALID_STATE",
            message=f"Interview is {interview.status} and cannot start live voice.",
            status_code=400,
        )

    api_key_clean = gemini_api_key.strip()
    if not api_key_clean:
        raise AppError(
            code="API_KEY_REQUIRED",
            message="Please paste your Gemini API key to start EXAVYA Live Voice.",
            status_code=400,
        )

    user = (
        await db.execute(select(User).where(User.id == principal.user_id))
    ).scalar_one_or_none()
    profile = (
        await db.execute(
            select(StudentProfile).where(StudentProfile.user_id == principal.user_id)
        )
    ).scalar_one_or_none()
    candidate_name = (
        profile.full_name.strip()
        if profile and profile.full_name and profile.full_name.strip()
        else None
    )
    resume_summary = (
        decrypt_text(interview.resume_summary_encrypted)
        if interview.resume_summary_encrypted
        else ""
    )
    resolved_lang: Literal["en-IN", "hi-IN", "hinglish"] = language or (
        "hi-IN" if interview.language == "hi-IN" else "en-IN"
    )
    system_instruction, greeting_prompt = _build_live_interview_instruction(
        candidate_name=candidate_name,
        discipline=interview.discipline,
        role_title=interview.role_title,
        language=resolved_lang,
        resume_summary=resume_summary,
    )

    max_seconds = 300
    try:
        interaction_id, auth_token, expires_at = await asyncio.to_thread(
            create_interaction_and_token_sync,
            api_key=api_key_clean,
            model=app_settings.gemini_live_model,
            language=resolved_lang,
            max_session_seconds=max_seconds,
            system_instruction_override=system_instruction,
        )
    except AppError:
        raise
    except Exception as exc:
        raise AppError(
            code="LIVE_SESSION_FAILED",
            message="Could not start live voice session. Check your API key and try again.",
            status_code=status.HTTP_502_BAD_GATEWAY,
        ) from exc

    if interview.status == "READY":
        interview.status = "IN_PROGRESS"
        interview.started_at = datetime.now(UTC)
        await db.commit()

    return {
        "interaction_id": interaction_id,
        "auth_token": auth_token,
        "model": app_settings.gemini_live_model,
        "expires_at": expires_at,
        "max_session_seconds": max_seconds,
        "greeting_prompt": greeting_prompt,
    }


async def complete_live_interview(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    interview_id: UUID,
    *,
    turns: list[tuple[str, str]],
    termination_reason: str,
    proctoring_warnings: list[str],
    duration_sec: float,
) -> InterviewReportOut:
    """Persist live voice transcript turns, record proctoring flags, and run AI evaluation."""
    interview = (
        await db.execute(select(Interview).where(Interview.id == interview_id))
    ).scalar_one_or_none()
    if interview is None:
        raise AppError(code="NOT_FOUND", message="Interview not found.", status_code=404)
    if interview.user_id != principal.user_id:
        raise AppError(code="FORBIDDEN", message="Not your interview.", status_code=403)
    if interview.status in {"AI_REVIEW_READY", "STAFF_REVIEW", "PUBLISHED"}:
        parsed = _parse_report(interview.ai_report_encrypted)
        if parsed is not None:
            return parsed
    if interview.status not in {"IN_PROGRESS", "READY"}:
        raise AppError(
            code="INVALID_STATE",
            message="Interview cannot be completed in its current state.",
            status_code=400,
        )

    existing_questions = await _load_questions_with_answers(db, interview.id)
    if not existing_questions:
        # Merge consecutive same-speaker turns so split utterances stay one Q or A.
        merged_turns: list[tuple[str, str]] = []
        for speaker, text in turns:
            cleaned = text.strip()
            if not cleaned:
                continue
            norm_speaker = "user" if speaker == "user" else "model"
            if merged_turns and merged_turns[-1][0] == norm_speaker:
                prev_speaker, prev_text = merged_turns[-1]
                merged_turns[-1] = (prev_speaker, f"{prev_text} {cleaned}")
            else:
                merged_turns.append((norm_speaker, cleaned))

        qa_pairs: list[tuple[str, str]] = []
        pending_question: str | None = None
        for speaker, cleaned in merged_turns:
            if speaker == "model":
                if pending_question is not None:
                    qa_pairs.append((pending_question, ""))
                pending_question = cleaned
            else:
                if pending_question is None:
                    pending_question = "Live voice introduction"
                qa_pairs.append((pending_question, cleaned))
                pending_question = None
        if pending_question is not None:
            qa_pairs.append((pending_question, ""))
        if not qa_pairs:
            qa_pairs.append(
                ("Live EXAVYA voice interview session", "(No spoken transcript captured)")
            )

        per_turn_sec = round(duration_sec / max(1, len(qa_pairs)), 2)
        for idx, (q_text, a_text) in enumerate(qa_pairs, start=1):
            q_row = InterviewQuestion(
                interview_id=interview.id,
                sequence_number=idx,
                difficulty_level=difficulty_for_sequence(idx),
                question_text=q_text,
            )
            db.add(q_row)
            await db.flush()
            if a_text:
                db.add(
                    InterviewAnswer(
                        question_id=q_row.id,
                        transcript_encrypted=encrypt_text(a_text),
                        duration_sec=per_turn_sec,
                    )
                )

    if proctoring_warnings or termination_reason == "PROCTORING_TERMINATED":
        note = (
            f"Live termination: {termination_reason}. "
            f"Proctoring warnings ({len(proctoring_warnings)}): "
            + "; ".join(proctoring_warnings[:10])
        )
        interview.error_message = note[:500]

    db.add(
        AuditEvent(
            actor_user_id=principal.user_id,
            action="INTERVIEW_LIVE_COMPLETED",
            target_type="interview",
            target_id=str(interview.id),
            metadata_json={
                "termination_reason": termination_reason,
                "warning_count": len(proctoring_warnings),
                "turn_count": len(turns),
                "duration_sec": duration_sec,
            },
        )
    )
    await db.flush()
    return await _finalize_interview(db, interview)
