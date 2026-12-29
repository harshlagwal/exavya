"""FastAPI router for candidate feedback, staff moderation, and public reviews."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.auth import AuthenticatedPrincipal, get_current_principal, verify_csrf
from app.core.rate_limit import rate_limit
from app.db.session import get_db_session
from app.modules.feedback import service
from app.modules.feedback.schemas import (
    CandidateFeedbackOut,
    FeedbackTargetType,
    ModerateFeedbackRequest,
    PublicFeedbackSummaryOut,
    StaffFeedbackItemOut,
    StaffFeedbackSummaryOut,
    SubmitFeedbackRequest,
    UpdateFeedbackPermissionRequest,
)

router = APIRouter(tags=["feedback"])


@router.get(
    "/feedback/target/{target_type}/{target_id}",
    response_model=CandidateFeedbackOut | None,
)
async def get_my_feedback_endpoint(
    target_type: FeedbackTargetType,
    target_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> CandidateFeedbackOut | None:
    """Fetch the signed-in candidate's feedback for a submitted exam or finished interview."""
    return await service.get_my_feedback_for_target(db, principal, target_type, target_id)


@router.post(
    "/feedback",
    response_model=CandidateFeedbackOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(verify_csrf),
        Depends(rate_limit(scope="feedback_submit", max_requests=20, window_seconds=3600)),
    ],
)
async def submit_feedback_endpoint(
    payload: SubmitFeedbackRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> CandidateFeedbackOut:
    """Submit one optional feedback entry per submitted exam attempt or finished interview."""
    return await service.submit_feedback(db, principal, payload)


@router.patch(
    "/feedback/{feedback_id}/permission",
    response_model=CandidateFeedbackOut,
    dependencies=[
        Depends(verify_csrf),
        Depends(rate_limit(scope="feedback_permission", max_requests=30, window_seconds=3600)),
    ],
)
async def update_feedback_permission_endpoint(
    feedback_id: UUID,
    payload: UpdateFeedbackPermissionRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> CandidateFeedbackOut:
    """Allow the owning candidate to withdraw/re-enable publishing permission or name display."""
    return await service.update_feedback_permission(db, principal, feedback_id, payload)


@router.get("/admin/feedback", response_model=StaffFeedbackSummaryOut)
async def staff_list_feedback_endpoint(
    target_type: str | None = Query(default=None),
    moderation_status: str | None = Query(default=None),
    from_date: datetime | None = Query(default=None),
    to_date: datetime | None = Query(default=None),
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> StaffFeedbackSummaryOut:
    """Staff feedback overview — strictly omits candidate identity and exam/interview scores."""
    return await service.list_staff_feedback(
        db,
        principal,
        target_type=target_type,
        moderation_status=moderation_status,
        from_date=from_date,
        to_date=to_date,
        limit=limit,
        offset=offset,
    )


@router.post(
    "/admin/feedback/{feedback_id}/moderate",
    response_model=StaffFeedbackItemOut,
    dependencies=[
        Depends(verify_csrf),
        Depends(rate_limit(scope="feedback_moderate", max_requests=120, window_seconds=3600)),
    ],
)
async def staff_moderate_feedback_endpoint(
    feedback_id: UUID,
    payload: ModerateFeedbackRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> StaffFeedbackItemOut:
    """Approve, Hide (category required), or Unpublish feedback. Never edits candidate text."""
    return await service.moderate_feedback(db, principal, feedback_id, payload)


@router.get(
    "/public/feedback",
    response_model=PublicFeedbackSummaryOut,
    dependencies=[Depends(rate_limit(scope="feedback_public", max_requests=60, window_seconds=60))],
)
async def public_feedback_endpoint(
    limit: int = Query(default=6, ge=1, le=6),
    offset: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db_session),
) -> PublicFeedbackSummaryOut:
    """Public aggregated rating & approved reviews (hidden until 5 distinct candidates rate)."""
    return await service.get_public_feedback(db, limit=limit, offset=offset)
