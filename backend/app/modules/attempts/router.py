"""Attempt lifecycle, answer persistence, submission, and result endpoints."""

from datetime import UTC, datetime
from uuid import UUID

from app.common.auth import AuthenticatedPrincipal, get_current_principal, verify_csrf
from app.core.errors import AppError
from app.core.logging import request_id_ctx
from app.db.session import get_db_session
from app.models import AttemptResult, ExamAttempt
from app.modules.attempts import service
from app.modules.attempts.schemas import (
    AttemptResultResponse,
    AttemptStateResponse,
    SaveAnswerRequest,
    SaveAnswerResponse,
    SubmitAttemptResponse,
)
from fastapi import APIRouter, Depends, Header, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter(tags=["attempts"])


@router.post(
    "/assignments/{assignment_id}/attempts",
    response_model=AttemptStateResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
async def start_attempt(
    assignment_id: UUID,
    idempotency_key: str = Header(alias="Idempotency-Key", min_length=8, max_length=128),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> AttemptStateResponse:
    """Start an exam attempt with Idempotency-Key and server-side paper randomisation."""
    if "CANDIDATE" not in principal.roles:
        raise AppError(
            code="FORBIDDEN",
            message="Only candidates can start exam attempts.",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    return await service.start_attempt(
        db,
        assignment_id=assignment_id,
        candidate_user_id=principal.user_id,
        idempotency_key=idempotency_key,
        request_id=request_id_ctx.get(),
    )


@router.get("/attempts/{attempt_id}/state", response_model=AttemptStateResponse)
async def get_attempt_state(
    attempt_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> AttemptStateResponse:
    """Return server-authoritative attempt state, remaining time, and saved answers."""
    attempt = await db.scalar(select(ExamAttempt).where(ExamAttempt.id == attempt_id))
    if attempt is None:
        raise AppError(
            code="ATTEMPT_NOT_FOUND",
            message="Exam attempt not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    if (
        attempt.candidate_user_id != principal.user_id
        and "candidate:read" not in principal.permissions
    ):
        raise AppError(
            code="FORBIDDEN",
            message="You do not have access to this attempt.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    now = datetime.now(UTC)
    if attempt.status == "IN_PROGRESS" and now >= attempt.expires_at:
        await service.grade_and_finalize_attempt(
            db,
            attempt=attempt,
            terminal_status="TIMED_OUT",
            submission_reason="DEADLINE_EXPIRED",
            now=now,
            request_id=request_id_ctx.get(),
        )
    return await service._load_attempt_state_dto(db, attempt, now)


@router.put(
    "/attempts/{attempt_id}/answers/{attempt_question_id}",
    response_model=SaveAnswerResponse,
    dependencies=[Depends(verify_csrf)],
)
async def save_answer(
    attempt_id: UUID,
    attempt_question_id: UUID,
    payload: SaveAnswerRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> SaveAnswerResponse:
    """Save or replace one answer with server deadline and revision checks."""
    ans = await service.save_answer(
        db,
        attempt_id=attempt_id,
        attempt_question_id=attempt_question_id,
        candidate_user_id=principal.user_id,
        payload=payload,
    )
    return SaveAnswerResponse(
        attempt_question_id=ans.attempt_question_id,
        selected_option_id=ans.selected_option_id,
        revision_no=ans.revision_no,
        saved_at=ans.saved_at,
    )


def _build_submit_response(attempt: ExamAttempt, result: AttemptResult) -> SubmitAttemptResponse:
    if result.release_status == "RELEASED":
        return SubmitAttemptResponse(
            attempt_id=attempt.id,
            status=attempt.status,
            release_status=result.release_status,
            result_available=True,
            message="Your assessment has been submitted and your official result is available.",
            score=result.score,
            max_score=result.max_score,
            correct_count=result.correct_count,
            incorrect_count=result.incorrect_count,
            unanswered_count=result.unanswered_count,
            graded_at=result.graded_at,
        )
    return SubmitAttemptResponse(
        attempt_id=attempt.id,
        status=attempt.status,
        release_status=result.release_status,
        result_available=False,
        message=(
            "Your assessment has been submitted. "
            "The result will be available after official release."
        ),
    )


@router.post(
    "/attempts/{attempt_id}/submit",
    response_model=SubmitAttemptResponse,
    dependencies=[Depends(verify_csrf)],
)
async def submit_attempt(
    attempt_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> SubmitAttemptResponse:
    """Atomically and idempotently submit and grade an exam attempt."""
    now = datetime.now(UTC)
    attempt = await db.scalar(
        select(ExamAttempt)
        .where(
            ExamAttempt.id == attempt_id,
            ExamAttempt.candidate_user_id == principal.user_id,
        )
        .with_for_update()
    )
    if attempt is None:
        raise AppError(
            code="ATTEMPT_NOT_FOUND",
            message="Exam attempt not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    existing_result = await db.scalar(
        select(AttemptResult).where(AttemptResult.attempt_id == attempt.id)
    )
    if existing_result is not None:
        return _build_submit_response(attempt, existing_result)

    if attempt.status != "IN_PROGRESS":
        raise AppError(
            code="ATTEMPT_NOT_SUBMITTABLE",
            message="Attempt cannot be submitted in its current state.",
            status_code=status.HTTP_409_CONFLICT,
        )

    terminal_status = "TIMED_OUT" if now >= attempt.expires_at else "SUBMITTED"
    reason = "DEADLINE_EXPIRED" if terminal_status == "TIMED_OUT" else "CANDIDATE_SUBMITTED"
    result = await service.grade_and_finalize_attempt(
        db,
        attempt=attempt,
        terminal_status=terminal_status,
        submission_reason=reason,
        now=now,
        request_id=request_id_ctx.get(),
    )
    return _build_submit_response(attempt, result)


@router.get("/attempts/{attempt_id}/result", response_model=AttemptResultResponse)
async def get_attempt_result(
    attempt_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> AttemptResultResponse:
    """Return result summary to the attempt owner (after release) or authorised staff."""
    attempt = await db.scalar(select(ExamAttempt).where(ExamAttempt.id == attempt_id))
    if attempt is None:
        raise AppError(
            code="ATTEMPT_NOT_FOUND",
            message="Exam attempt not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    is_staff = "candidate:read" in principal.permissions
    if attempt.candidate_user_id != principal.user_id and not is_staff:
        raise AppError(
            code="FORBIDDEN",
            message="You do not have access to this result.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    result = await db.scalar(select(AttemptResult).where(AttemptResult.attempt_id == attempt.id))
    if result is None:
        raise AppError(
            code="RESULT_NOT_READY",
            message="Result is not yet available.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    if not is_staff and result.release_status != "RELEASED":
        raise AppError(
            code="RESULT_NOT_RELEASED",
            message="Result has not been released yet.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    return AttemptResultResponse(
        attempt_id=attempt.id,
        status=attempt.status,
        score=result.score,
        max_score=result.max_score,
        correct_count=result.correct_count,
        incorrect_count=result.incorrect_count,
        unanswered_count=result.unanswered_count,
        graded_at=result.graded_at,
        release_status=result.release_status,
    )
