"""Staff proctoring review queue and decision endpoints."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.auth import AuthenticatedPrincipal, require_permissions, verify_csrf
from app.core.errors import AppError
from app.core.logging import request_id_ctx
from app.db.session import get_db_session
from app.models import ReviewCase
from app.modules.reviews import service as review_service
from app.modules.reviews.schemas import (
    DecideReviewCaseRequest,
    ReopenReviewCaseRequest,
    ReviewCaseItem,
)

router = APIRouter(prefix="/staff/reviews", tags=["reviews"])
require_proctoring_review = require_permissions("proctoring:review")


@router.get("", response_model=list[ReviewCaseItem])
async def list_review_cases(
    status_filter: str = Query(default="OPEN", alias="status"),
    limit: int = Query(default=50, ge=1, le=100),
    _principal: AuthenticatedPrincipal = Depends(require_proctoring_review),
    db: AsyncSession = Depends(get_db_session),
) -> list[ReviewCaseItem]:
    """List proctoring review cases for authorised reviewers."""
    rows = (
        await db.execute(
            select(ReviewCase)
            .where(ReviewCase.status == status_filter)
            .order_by(ReviewCase.created_at)
            .limit(limit)
        )
    ).scalars().all()
    return [
        ReviewCaseItem(
            id=r.id,
            attempt_id=r.attempt_id,
            status=r.status,
            priority=r.priority,
            decision=r.decision,
            decision_reason=r.decision_reason,
            reviewed_at=r.reviewed_at,
            created_at=r.created_at,
        )
        for r in rows
    ]


@router.post(
    "/{case_id}/decide",
    response_model=ReviewCaseItem,
    dependencies=[Depends(verify_csrf)],
)
async def decide_review_case(
    case_id: UUID,
    payload: DecideReviewCaseRequest,
    principal: AuthenticatedPrincipal = Depends(require_proctoring_review),
    db: AsyncSession = Depends(get_db_session),
) -> ReviewCaseItem:
    """Record human reviewer decision and close the review case."""
    case = await db.scalar(select(ReviewCase).where(ReviewCase.id == case_id).with_for_update())
    if case is None:
        raise AppError(
            code="REVIEW_CASE_NOT_FOUND",
            message="Review case not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    case, _, _ = await review_service.decide_review_case(
        db,
        case=case,
        staff_user_id=principal.user_id,
        action=payload.action,
        decision=payload.decision,
        decision_reason=payload.decision_reason,
        evidence_id=payload.evidence_id,
        request_id=request_id_ctx.get(),
    )
    return ReviewCaseItem(
        id=case.id,
        attempt_id=case.attempt_id,
        status=case.status,
        priority=case.priority,
        decision=case.decision,
        decision_reason=case.decision_reason,
        reviewed_at=case.reviewed_at,
        created_at=case.created_at,
    )


@router.post(
    "/{case_id}/reopen",
    response_model=ReviewCaseItem,
    dependencies=[Depends(verify_csrf)],
)
async def reopen_review_case(
    case_id: UUID,
    payload: ReopenReviewCaseRequest,
    principal: AuthenticatedPrincipal = Depends(require_proctoring_review),
    db: AsyncSession = Depends(get_db_session),
) -> ReviewCaseItem:
    """Reopen a closed review case for authorized re-review."""
    case = await db.scalar(select(ReviewCase).where(ReviewCase.id == case_id).with_for_update())
    if case is None:
        raise AppError(
            code="REVIEW_CASE_NOT_FOUND",
            message="Review case not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    case = await review_service.reopen_review_case(
        db,
        case=case,
        staff_user_id=principal.user_id,
        reason=payload.reason,
        request_id=request_id_ctx.get(),
    )
    return ReviewCaseItem(
        id=case.id,
        attempt_id=case.attempt_id,
        status=case.status,
        priority=case.priority,
        decision=case.decision,
        decision_reason=case.decision_reason,
        reviewed_at=case.reviewed_at,
        created_at=case.created_at,
    )
