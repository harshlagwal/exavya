"""Shared staff review decision and reopen service."""

from datetime import UTC, datetime
from uuid import UUID

from fastapi import status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.models import AuditEvent, EvidenceObject, ExamAttempt, ReviewCase

_ACTION_TO_DECISION = {
    "CONFIRMED": "CONFIRMED_VIOLATION",
    "DISMISSED": "CLEARED",
    "INCONCLUSIVE": "INCONCLUSIVE",
}

_ACTION_TO_EVIDENCE_STATUS = {
    "CONFIRMED": "CONFIRMED",
    "DISMISSED": "DISMISSED",
    "INCONCLUSIVE": "INCONCLUSIVE",
}

_DECISION_TO_EVIDENCE_STATUS = {
    "CONFIRMED_VIOLATION": "CONFIRMED",
    "CLEARED": "DISMISSED",
    "INCONCLUSIVE": "INCONCLUSIVE",
}


async def decide_review_case(
    db: AsyncSession,
    *,
    case: ReviewCase,
    staff_user_id: UUID,
    action: str | None,
    decision: str | None,
    decision_reason: str,
    evidence_id: UUID | None = None,
    attempt: ExamAttempt | None = None,
    request_id: str | None = None,
) -> tuple[ReviewCase, ExamAttempt | None, datetime]:
    """Record a staff review decision using one shared, closed-case-safe workflow."""
    if case.status == "CLOSED":
        raise AppError(
            code="REVIEW_CASE_CLOSED",
            message=(
                "Review case is already closed and must be reopened "
                "before recording a new decision."
            ),
            status_code=status.HTTP_409_CONFLICT,
        )

    if action is None and decision is None:
        raise AppError(
            code="INVALID_REVIEW_ACTION",
            message="Either action or decision is required.",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        )

    reason = decision_reason.strip()
    if len(reason) < 5:
        raise AppError(
            code="INVALID_REVIEW_REASON",
            message="Reviewer explanation must be at least 5 characters.",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        )

    now = datetime.now(UTC)

    if action == "REQUEST_EXPLANATION":
        case.status = "IN_REVIEW"
        case.assigned_reviewer_id = staff_user_id
        case.decision_reason = reason
        case.reviewed_at = now
        audit_decision = "REQUEST_EXPLANATION"
    else:
        resolved_decision = (
            _ACTION_TO_DECISION[action] if action is not None else decision
        )
        if resolved_decision is None:
            raise AppError(
                code="INVALID_REVIEW_ACTION",
                message="A valid review action or decision is required.",
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )

        case.status = "CLOSED"
        case.assigned_reviewer_id = staff_user_id
        case.decision = resolved_decision
        case.decision_reason = reason
        case.reviewed_at = now
        audit_decision = resolved_decision

        ev_status = (
            _ACTION_TO_EVIDENCE_STATUS.get(action or "")
            or _DECISION_TO_EVIDENCE_STATUS[resolved_decision]
        )
        ev_stmt = select(EvidenceObject).where(EvidenceObject.attempt_id == case.attempt_id)
        if evidence_id is not None:
            ev_stmt = ev_stmt.where(EvidenceObject.id == evidence_id)
        for ev in (await db.scalars(ev_stmt)).all():
            ev.review_status = ev_status
            ev.reviewer_id = staff_user_id
            ev.reviewed_at = now

        if attempt is None:
            attempt = await db.scalar(
                select(ExamAttempt).where(ExamAttempt.id == case.attempt_id)
            )
        if attempt is not None and attempt.status == "UNDER_REVIEW":
            attempt.status = "FINAL"

    db.add(
        AuditEvent(
            actor_user_id=staff_user_id,
            action="REVIEW_CASE_DECIDED",
            target_type="review_case",
            target_id=str(case.id),
            request_id=request_id,
            metadata_json={
                "attempt_id": str(case.attempt_id),
                "decision": audit_decision,
                "reason": reason,
                "evidence_id": str(evidence_id) if evidence_id else None,
            },
        )
    )
    await db.commit()
    return case, attempt, now


async def reopen_review_case(
    db: AsyncSession,
    *,
    case: ReviewCase,
    staff_user_id: UUID,
    reason: str,
    request_id: str | None = None,
) -> ReviewCase:
    """Reopen a closed review case for authorized re-review while preserving audit history."""
    cleaned_reason = reason.strip()
    if len(cleaned_reason) < 5:
        raise AppError(
            code="INVALID_REOPEN_REASON",
            message="Reopen reason must be at least 5 characters.",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        )

    if case.status != "CLOSED":
        raise AppError(
            code="REVIEW_CASE_NOT_CLOSED",
            message="Only closed review cases can be reopened.",
            status_code=status.HTTP_409_CONFLICT,
        )

    case.status = "IN_REVIEW"
    case.assigned_reviewer_id = staff_user_id

    db.add(
        AuditEvent(
            actor_user_id=staff_user_id,
            action="REVIEW_CASE_REOPENED",
            target_type="review_case",
            target_id=str(case.id),
            request_id=request_id,
            metadata_json={
                "attempt_id": str(case.attempt_id),
                "previous_decision": case.decision,
                "reason": cleaned_reason,
            },
        )
    )
    await db.commit()
    return case
