"""Staff assessment authoring endpoints under /api/v1/staff/assessments."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.auth import AuthenticatedPrincipal, require_permissions, verify_csrf
from app.core.logging import request_id_ctx
from app.db.session import get_db_session
from app.models import Assessment
from app.modules.assessments import service
from app.modules.assessments.schemas import AssessmentSummary, CreateAssessmentRequest

router = APIRouter(prefix="/staff/assessments", tags=["assessments"])
require_exam_manage = require_permissions("exam:manage")


@router.get("", response_model=list[AssessmentSummary])
async def list_assessments(
    limit: int = Query(default=50, ge=1, le=100),
    _principal: AuthenticatedPrincipal = Depends(require_exam_manage),
    db: AsyncSession = Depends(get_db_session),
) -> list[AssessmentSummary]:
    """List assessments for exam managers."""
    rows = (await db.execute(select(Assessment).limit(limit))).scalars().all()
    return [
        AssessmentSummary(
            id=r.id,
            subject_id=r.subject_id,
            title=r.title,
            duration_seconds=r.duration_seconds,
            question_count=r.question_count,
            pass_mark=r.pass_mark,
            status=r.status,
            published_at=r.published_at,
        )
        for r in rows
    ]


@router.post(
    "",
    response_model=AssessmentSummary,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
async def create_assessment(
    payload: CreateAssessmentRequest,
    principal: AuthenticatedPrincipal = Depends(require_exam_manage),
    db: AsyncSession = Depends(get_db_session),
) -> AssessmentSummary:
    """Create a draft assessment with configurable duration and question count."""
    assessment = await service.create_assessment(
        db,
        payload=payload,
        actor_user_id=principal.user_id,
        request_id=request_id_ctx.get(),
    )
    return AssessmentSummary(
        id=assessment.id,
        subject_id=assessment.subject_id,
        title=assessment.title,
        duration_seconds=assessment.duration_seconds,
        question_count=assessment.question_count,
        pass_mark=assessment.pass_mark,
        status=assessment.status,
        published_at=assessment.published_at,
    )


@router.post(
    "/{assessment_id}/publish",
    response_model=AssessmentSummary,
    dependencies=[Depends(verify_csrf)],
)
async def publish_assessment(
    assessment_id: UUID,
    principal: AuthenticatedPrincipal = Depends(require_exam_manage),
    db: AsyncSession = Depends(get_db_session),
) -> AssessmentSummary:
    """Publish a draft assessment."""
    assessment = await service.publish_assessment(
        db,
        assessment_id=assessment_id,
        actor_user_id=principal.user_id,
        request_id=request_id_ctx.get(),
    )
    return AssessmentSummary(
        id=assessment.id,
        subject_id=assessment.subject_id,
        title=assessment.title,
        duration_seconds=assessment.duration_seconds,
        question_count=assessment.question_count,
        pass_mark=assessment.pass_mark,
        status=assessment.status,
        published_at=assessment.published_at,
    )
