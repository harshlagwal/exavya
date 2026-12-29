"""Institution search, review requests, and staff import endpoints."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select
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
from app.models import InstitutionReviewRequest
from app.modules.institutions import service
from app.modules.institutions.schemas import (
    CreateInstitutionReviewRequest,
    InstitutionImportBatchRequest,
    InstitutionImportBatchResponse,
    InstitutionReviewItem,
    InstitutionSearchItem,
    InstitutionSearchResponse,
    ResolveInstitutionReviewRequest,
)

router = APIRouter(tags=["institutions"])
require_exam_manage = require_permissions("exam:manage")


@router.get("/institutions/search", response_model=InstitutionSearchResponse)
async def search_institutions(
    q: str = Query(min_length=2, max_length=100),
    state_code: str | None = Query(default=None, min_length=2, max_length=16),
    limit: int = Query(default=20, ge=1, le=20),
    db: AsyncSession = Depends(get_db_session),
) -> InstitutionSearchResponse:
    """Paginated institution autocomplete capped at 20 results."""
    rows = await service.search_institutions(
        db, query=q, state_code=state_code, limit=limit
    )
    return InstitutionSearchResponse(
        items=[
            InstitutionSearchItem(
                id=row.id,
                canonical_name=row.canonical_name,
                institution_type=row.institution_type,
                state_code=row.state_code,
                district=row.district,
            )
            for row in rows
        ]
    )


@router.post(
    "/institutions/review-requests",
    response_model=InstitutionReviewItem,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
async def submit_institution_review_request(
    payload: CreateInstitutionReviewRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> InstitutionReviewItem:
    """Allow an authenticated candidate to submit an unlisted institution."""
    if "CANDIDATE" not in principal.roles:
        raise AppError(
            code="FORBIDDEN",
            message="Only candidates can submit unlisted institution requests.",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    req = await service.create_review_request(
        db,
        candidate_user_id=principal.user_id,
        payload=payload,
        request_id=request_id_ctx.get(),
    )
    return InstitutionReviewItem(
        id=req.id,
        candidate_user_id=req.candidate_user_id,
        submitted_name=req.submitted_name,
        state_code=req.state_code,
        status=req.status,
        created_at=req.created_at,
    )


@router.post(
    "/staff/institutions/imports",
    response_model=InstitutionImportBatchResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
async def import_institutions(
    payload: InstitutionImportBatchRequest,
    principal: AuthenticatedPrincipal = Depends(require_exam_manage),
    db: AsyncSession = Depends(get_db_session),
) -> InstitutionImportBatchResponse:
    """Import and reconcile an official institution dataset batch."""
    batch = await service.import_institution_batch(
        db,
        payload=payload,
        actor_user_id=principal.user_id,
        request_id=request_id_ctx.get(),
    )
    return InstitutionImportBatchResponse(
        batch_id=batch.id,
        source_code=batch.source_code,
        status=batch.status,
        records_seen=batch.records_seen,
        records_created=batch.records_created,
        records_updated=batch.records_updated,
        records_rejected=batch.records_rejected,
    )


@router.get("/staff/institutions/review-requests", response_model=list[InstitutionReviewItem])
async def list_institution_review_requests(
    status_filter: str = Query(default="PENDING", alias="status"),
    limit: int = Query(default=50, ge=1, le=100),
    _principal: AuthenticatedPrincipal = Depends(require_exam_manage),
    db: AsyncSession = Depends(get_db_session),
) -> list[InstitutionReviewItem]:
    """List unlisted institution verification requests for staff review."""
    rows = (
        await db.execute(
            select(InstitutionReviewRequest)
            .where(InstitutionReviewRequest.status == status_filter)
            .order_by(InstitutionReviewRequest.created_at)
            .limit(limit)
        )
    ).scalars().all()
    return [
        InstitutionReviewItem(
            id=r.id,
            candidate_user_id=r.candidate_user_id,
            submitted_name=r.submitted_name,
            state_code=r.state_code,
            status=r.status,
            created_at=r.created_at,
        )
        for r in rows
    ]


@router.post(
    "/staff/institutions/review-requests/{request_id}/resolve",
    response_model=InstitutionReviewItem,
    dependencies=[Depends(verify_csrf)],
)
async def resolve_institution_review_request(
    request_id: UUID,
    payload: ResolveInstitutionReviewRequest,
    principal: AuthenticatedPrincipal = Depends(require_exam_manage),
    db: AsyncSession = Depends(get_db_session),
) -> InstitutionReviewItem:
    """Approve or reject an unlisted institution review request."""
    req = await service.resolve_review_request(
        db,
        review_request_id=request_id,
        reviewer_user_id=principal.user_id,
        payload=payload,
        request_id=request_id_ctx.get(),
    )
    return InstitutionReviewItem(
        id=req.id,
        candidate_user_id=req.candidate_user_id,
        submitted_name=req.submitted_name,
        state_code=req.state_code,
        status=req.status,
        created_at=req.created_at,
    )
