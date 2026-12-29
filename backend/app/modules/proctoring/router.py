"""Proctoring consent, readiness, event ingestion, evidence, and candidate appeal endpoints."""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Request, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.auth import (
    AuthenticatedPrincipal,
    get_current_principal,
    require_permissions,
    verify_csrf,
)
from app.core.logging import request_id_ctx
from app.core.rate_limit import rate_limit
from app.db.session import get_db_session
from app.modules.proctoring import service
from app.modules.proctoring.companion import companion_router
from app.modules.proctoring.schemas import (
    AppealResponse,
    ConsentCreateRequest,
    ConsentResponse,
    CreateAppealRequest,
    EvidenceUploadResponse,
    ProctoringEventRequest,
    ProctoringEventResponse,
    ProctoringSessionRequest,
    ProctoringSessionResponse,
)

router = APIRouter(tags=["proctoring"])
router.include_router(companion_router)
require_proctoring_review = require_permissions("proctoring:review")


@router.post(
    "/consent",
    response_model=ConsentResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
async def record_consent(
    payload: ConsentCreateRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> ConsentResponse:
    """Record candidate's versioned monitoring consent notice acceptance."""
    record = await service.record_consent(
        db,
        user_id=principal.user_id,
        payload=payload,
        request_id=request_id_ctx.get(),
    )
    return ConsentResponse(
        id=record.id,
        notice_version=record.notice_version,
        purpose_code=record.purpose_code,
        capture_mode=record.capture_mode,
        accepted_at=record.accepted_at,
    )


@router.post(
    "/attempts/{attempt_id}/proctoring-session",
    response_model=ProctoringSessionResponse,
    dependencies=[Depends(verify_csrf)],
)
async def register_proctoring_session(
    attempt_id: UUID,
    payload: ProctoringSessionRequest,
    request: Request,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> ProctoringSessionResponse:
    """Record camera/mic readiness and server-verified browser/SEB mode."""
    # Never trust a simple client flag; require SEB request/config header verification
    seb_verified = bool(request.headers.get("X-SafeExamBrowser-ConfigKeyHash"))
    session_obj = await service.upsert_proctoring_session(
        db,
        attempt_id=attempt_id,
        candidate_user_id=principal.user_id,
        payload=payload,
        seb_header_verified=seb_verified,
    )
    return ProctoringSessionResponse(
        id=session_obj.id,
        attempt_id=session_obj.attempt_id,
        browser_mode=session_obj.browser_mode,
        camera_state=session_obj.camera_state,
        microphone_state=session_obj.microphone_state,
    )


@router.post(
    "/attempts/{attempt_id}/proctoring-events",
    response_model=ProctoringEventResponse,
    dependencies=[
        Depends(verify_csrf),
        Depends(rate_limit(scope="proctoring_events", max_requests=60, window_seconds=60)),
    ],
)
async def ingest_event(
    attempt_id: UUID,
    payload: ProctoringEventRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> ProctoringEventResponse:
    """Ingest allowlisted proctoring event and evaluate server-side warning policy."""
    return await service.ingest_proctoring_event(
        db,
        attempt_id=attempt_id,
        candidate_user_id=principal.user_id,
        payload=payload,
        request_id=request_id_ctx.get(),
    )


@router.post(
    "/attempts/{attempt_id}/appeals",
    response_model=AppealResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
async def create_appeal(
    attempt_id: UUID,
    payload: CreateAppealRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> AppealResponse:
    """Submit a candidate appeal for human review."""
    appeal = await service.submit_appeal(
        db,
        attempt_id=attempt_id,
        candidate_user_id=principal.user_id,
        payload=payload,
        request_id=request_id_ctx.get(),
    )
    return AppealResponse(
        id=appeal.id,
        attempt_id=appeal.attempt_id,
        status=appeal.status,
        created_at=appeal.created_at,
    )


@router.post(
    "/attempts/{attempt_id}/proctoring-events/{event_id}/evidence",
    response_model=EvidenceUploadResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(verify_csrf),
        Depends(rate_limit(scope="evidence_upload", max_requests=30, window_seconds=60)),
    ],
)
async def upload_event_evidence(
    attempt_id: UUID,
    event_id: UUID,
    file: Annotated[UploadFile, File()],
    camera_source: Annotated[Literal["LAPTOP", "PHONE_COMPANION", "UNKNOWN"], Form()] = "LAPTOP",
    captured_at: Annotated[datetime | None, Form()] = None,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> EvidenceUploadResponse:
    """Validate, re-encode, and privately store a snapshot for a confirmed proctoring event."""
    raw_bytes = await file.read()
    return await service.upload_event_evidence(
        db,
        attempt_id=attempt_id,
        event_id=event_id,
        candidate_user_id=principal.user_id,
        raw_bytes=raw_bytes,
        camera_source=camera_source,
        captured_at=captured_at,
        request_id=request_id_ctx.get(),
    )


@router.get("/staff/evidence/{evidence_id}")
async def get_staff_evidence(
    evidence_id: UUID,
    principal: AuthenticatedPrincipal = Depends(require_proctoring_review),
    db: AsyncSession = Depends(get_db_session),
) -> Response:
    """Stream private evidence snapshot to authorized staff reviewers."""
    data, content_type = await service.retrieve_staff_evidence(
        db,
        evidence_id=evidence_id,
        staff_user_id=principal.user_id,
        request_id=request_id_ctx.get(),
    )
    return Response(
        content=data,
        media_type=content_type,
        headers={"Cache-Control": "private, no-store"},
    )
