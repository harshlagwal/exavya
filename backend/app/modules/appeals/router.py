"""Candidate & Staff Appeal Management API endpoints."""

from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.auth import (
    AuthenticatedPrincipal,
    get_current_principal,
    require_permissions,
    verify_csrf,
)
from app.core.errors import AppError
from app.core.logging import request_id_ctx
from app.db.session import get_db_session
from app.modules.appeals import service as appeals_service
from app.modules.appeals.schemas import (
    CandidateAppealDetailItem,
    DecideAppealPayload,
    ProvideAppealInfoRequest,
    RequestAppealInfoPayload,
    StaffAppealDossierResponse,
    StaffAppealsListResponse,
    SubmitReportAppealRequest,
)

candidate_appeals_router = APIRouter(prefix="/candidate/appeals", tags=["candidate-appeals"])
staff_appeals_router = APIRouter(prefix="/staff/appeals", tags=["staff-appeals"])

require_appeals_review = require_permissions("exam:appeals:review")


def _require_staff_appeal_viewer(principal: AuthenticatedPrincipal) -> None:
    if not (principal.permissions & {"exam:reports:read", "exam:appeals:review"}):
        raise AppError(
            code="FORBIDDEN",
            message="Staff appeal read permission required.",
            status_code=status.HTTP_403_FORBIDDEN,
        )


def _require_candidate(principal: AuthenticatedPrincipal) -> None:
    if "CANDIDATE" not in principal.roles:
        raise AppError(
            code="FORBIDDEN",
            message="Candidate role required.",
            status_code=status.HTTP_403_FORBIDDEN,
        )


@candidate_appeals_router.get(
    "/detailed",
    response_model=list[CandidateAppealDetailItem],
)
async def list_my_detailed_appeals(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> list[CandidateAppealDetailItem]:
    """List candidate's appeals with full status history and decisions."""
    _require_candidate(principal)
    return await appeals_service.list_candidate_appeals_detailed(
        db, candidate_user_id=principal.user_id
    )


@candidate_appeals_router.post(
    "",
    response_model=CandidateAppealDetailItem,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
async def submit_my_report_appeal(
    payload: SubmitReportAppealRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> CandidateAppealDetailItem:
    """Submit a candidate appeal against their own PUBLISHED examination report."""
    _require_candidate(principal)
    return await appeals_service.submit_report_appeal(
        db,
        candidate_user_id=principal.user_id,
        payload=payload,
        request_id=request_id_ctx.get(),
    )


@candidate_appeals_router.post(
    "/{appeal_id}/provide-info",
    response_model=CandidateAppealDetailItem,
    dependencies=[Depends(verify_csrf)],
)
async def provide_my_appeal_info(
    appeal_id: UUID,
    payload: ProvideAppealInfoRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> CandidateAppealDetailItem:
    """Provide candidate clarification when staff requested additional information."""
    _require_candidate(principal)
    return await appeals_service.provide_appeal_information(
        db,
        appeal_id=appeal_id,
        candidate_user_id=principal.user_id,
        payload=payload,
        request_id=request_id_ctx.get(),
    )


@staff_appeals_router.get("", response_model=StaffAppealsListResponse)
async def list_staff_appeals(
    status_filter: str = Query(default="ALL"),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> StaffAppealsListResponse:
    """Paginated Staff Appeal Management queue with real SQL summary metrics."""
    _require_staff_appeal_viewer(principal)
    return await appeals_service.list_staff_appeals(
        db,
        status_filter=status_filter,
        date_from=date_from,
        date_to=date_to,
        search=search,
        page=page,
        page_size=page_size,
    )


@staff_appeals_router.get("/{appeal_id}", response_model=StaffAppealDossierResponse)
async def get_staff_appeal_dossier(
    appeal_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> StaffAppealDossierResponse:
    """Return full Appeal Examination Dossier with original evidence and review history."""
    _require_staff_appeal_viewer(principal)
    return await appeals_service.get_staff_appeal_dossier(db, appeal_id=appeal_id)


@staff_appeals_router.post(
    "/{appeal_id}/open-review",
    response_model=CandidateAppealDetailItem,
    dependencies=[Depends(verify_csrf)],
)
async def open_staff_appeal_review(
    appeal_id: UUID,
    principal: AuthenticatedPrincipal = Depends(require_appeals_review),
    db: AsyncSession = Depends(get_db_session),
) -> CandidateAppealDetailItem:
    """Open an appeal for staff review and assign reviewer from principal."""
    return await appeals_service.open_appeal_for_review(
        db,
        appeal_id=appeal_id,
        staff_user_id=principal.user_id,
        request_id=request_id_ctx.get(),
    )


@staff_appeals_router.post(
    "/{appeal_id}/request-info",
    response_model=CandidateAppealDetailItem,
    dependencies=[Depends(verify_csrf)],
)
async def request_staff_appeal_info(
    appeal_id: UUID,
    payload: RequestAppealInfoPayload,
    principal: AuthenticatedPrincipal = Depends(require_appeals_review),
    db: AsyncSession = Depends(get_db_session),
) -> CandidateAppealDetailItem:
    """Request additional candidate information without resolving the appeal."""
    return await appeals_service.request_more_information(
        db,
        appeal_id=appeal_id,
        staff_user_id=principal.user_id,
        payload=payload,
        request_id=request_id_ctx.get(),
    )


@staff_appeals_router.post(
    "/{appeal_id}/decide",
    response_model=CandidateAppealDetailItem,
    dependencies=[Depends(verify_csrf)],
)
async def decide_staff_appeal(
    appeal_id: UUID,
    payload: DecideAppealPayload,
    principal: AuthenticatedPrincipal = Depends(require_appeals_review),
    db: AsyncSession = Depends(get_db_session),
) -> CandidateAppealDetailItem:
    """Record a final appeal decision with audit history and optional revised draft."""
    return await appeals_service.decide_appeal(
        db,
        appeal_id=appeal_id,
        staff_user_id=principal.user_id,
        staff_permissions=principal.permissions,
        payload=payload,
        request_id=request_id_ctx.get(),
    )
