"""Staff publication & candidate examination report API endpoints."""

from uuid import UUID

from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.auth import (
    AuthenticatedPrincipal,
    get_current_principal,
    require_permissions,
    verify_csrf,
)
from app.core.logging import request_id_ctx
from app.db.session import get_db_session
from app.modules.reports import service as report_service
from app.modules.reports.schemas import (
    CandidateReportItem,
    GenerateDraftReportRequest,
    PublishReportRequest,
    ReportVersionItem,
    RevokeReportRequest,
    StaffAttemptReportOverview,
)

staff_reports_router = APIRouter(
    prefix="/staff/examination-attempts",
    tags=["staff-reports"],
)
candidate_reports_router = APIRouter(
    prefix="/candidate/reports",
    tags=["candidate-reports"],
)

require_exam_reports_read = require_permissions("exam:reports:read")
require_exam_reports_publish = require_permissions("exam:reports:publish")


@staff_reports_router.get(
    "/{attempt_id}/reports",
    response_model=StaffAttemptReportOverview,
)
async def get_staff_report_overview(
    attempt_id: UUID,
    _principal: AuthenticatedPrincipal = Depends(require_exam_reports_read),
    db: AsyncSession = Depends(get_db_session),
) -> StaffAttemptReportOverview:
    """Return report eligibility and version history for an examination attempt."""
    return await report_service.get_staff_attempt_report_overview(db, attempt_id=attempt_id)


@staff_reports_router.post(
    "/{attempt_id}/reports/draft",
    response_model=ReportVersionItem,
    dependencies=[Depends(verify_csrf)],
)
async def generate_staff_draft_report(
    attempt_id: UUID,
    payload: GenerateDraftReportRequest,
    principal: AuthenticatedPrincipal = Depends(require_exam_reports_publish),
    db: AsyncSession = Depends(get_db_session),
) -> ReportVersionItem:
    """Generate a versioned draft PDF report stored in private object storage."""
    return await report_service.generate_draft_report(
        db,
        attempt_id=attempt_id,
        staff_user_id=principal.user_id,
        selected_evidence_ids=payload.selected_evidence_ids,
        staff_explanation=payload.staff_explanation,
        request_id=request_id_ctx.get(),
    )


@staff_reports_router.get("/{attempt_id}/reports/{report_id}/preview")
async def preview_staff_report_pdf(
    attempt_id: UUID,
    report_id: UUID,
    principal: AuthenticatedPrincipal = Depends(require_exam_reports_read),
    db: AsyncSession = Depends(get_db_session),
) -> Response:
    """Stream stored PDF bytes for authorized staff preview."""
    pdf_bytes, filename = await report_service.preview_draft_report_pdf(
        db,
        attempt_id=attempt_id,
        report_id=report_id,
        staff_user_id=principal.user_id,
        request_id=request_id_ctx.get(),
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{filename}"',
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@staff_reports_router.post(
    "/{attempt_id}/reports/{report_id}/publish",
    response_model=ReportVersionItem,
    dependencies=[Depends(verify_csrf)],
)
async def publish_staff_report(
    attempt_id: UUID,
    report_id: UUID,
    payload: PublishReportRequest,
    principal: AuthenticatedPrincipal = Depends(require_exam_reports_publish),
    db: AsyncSession = Depends(get_db_session),
) -> ReportVersionItem:
    """Approve and publish an eligible candidate examination report."""
    return await report_service.publish_report(
        db,
        attempt_id=attempt_id,
        report_id=report_id,
        staff_user_id=principal.user_id,
        publication_reason=payload.publication_reason,
        confirm_publication=payload.confirm_publication,
        request_id=request_id_ctx.get(),
    )


@staff_reports_router.post(
    "/{attempt_id}/reports/{report_id}/revoke",
    response_model=ReportVersionItem,
    dependencies=[Depends(verify_csrf)],
)
async def revoke_staff_report(
    attempt_id: UUID,
    report_id: UUID,
    payload: RevokeReportRequest,
    principal: AuthenticatedPrincipal = Depends(require_exam_reports_publish),
    db: AsyncSession = Depends(get_db_session),
) -> ReportVersionItem:
    """Revoke a published candidate report so it is no longer accessible."""
    return await report_service.revoke_report(
        db,
        attempt_id=attempt_id,
        report_id=report_id,
        staff_user_id=principal.user_id,
        revocation_reason=payload.revocation_reason,
        request_id=request_id_ctx.get(),
    )


@candidate_reports_router.get("", response_model=list[CandidateReportItem])
async def list_my_reports(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> list[CandidateReportItem]:
    """List only PUBLISHED examination reports owned by the authenticated candidate."""
    return await report_service.list_candidate_reports(
        db, candidate_user_id=principal.user_id
    )


@candidate_reports_router.get("/{report_id}", response_model=CandidateReportItem)
async def get_my_report(
    report_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> CandidateReportItem:
    """Fetch metadata for one PUBLISHED report owned by the authenticated candidate."""
    return await report_service.get_candidate_report(
        db,
        report_id=report_id,
        candidate_user_id=principal.user_id,
        request_id=request_id_ctx.get(),
    )


@candidate_reports_router.get("/{report_id}/download")
async def download_my_report_pdf(
    report_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> Response:
    """Securely stream a PUBLISHED candidate examination report PDF."""
    pdf_bytes, filename = await report_service.download_candidate_report_pdf(
        db,
        report_id=report_id,
        candidate_user_id=principal.user_id,
        request_id=request_id_ctx.get(),
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )
