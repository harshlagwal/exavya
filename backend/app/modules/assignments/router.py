"""Assignment endpoints for staff creation and candidate dashboard listing."""

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, status
from sqlalchemy import or_, select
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
from app.models import (
    Assessment,
    AssessmentAssignment,
    AuditEvent,
    CandidateNotification,
    StudentProfile,
    Subject,
)
from app.modules.assignments.schemas import (
    AssignmentSummary,
    CandidateAssignmentItem,
    CreateAssignmentRequest,
)

router = APIRouter(tags=["assignments"])
require_exam_manage = require_permissions("exam:manage")


@router.post(
    "/staff/assignments",
    response_model=AssignmentSummary,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
async def create_assignment(
    payload: CreateAssignmentRequest,
    principal: AuthenticatedPrincipal = Depends(require_exam_manage),
    db: AsyncSession = Depends(get_db_session),
) -> AssignmentSummary:
    """Assign a published assessment to a candidate or institution."""
    assessment = await db.scalar(select(Assessment).where(Assessment.id == payload.assessment_id))
    if assessment is None or assessment.status != "PUBLISHED":
        raise AppError(
            code="ASSESSMENT_NOT_PUBLISHED",
            message="Assessment must exist and be published before assigning.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    assignment = AssessmentAssignment(
        assessment_id=payload.assessment_id,
        candidate_user_id=payload.candidate_user_id,
        institution_id=payload.institution_id,
        opens_at=payload.opens_at,
        closes_at=payload.closes_at,
        attempt_limit=payload.attempt_limit,
        status="PUBLISHED",
    )
    db.add(assignment)
    await db.flush()

    if payload.candidate_user_id is not None:
        db.add(
            CandidateNotification(
                user_id=payload.candidate_user_id,
                category="ASSIGNMENT",
                title="New Exam Scheduled",
                body=f"{assessment.title} has been scheduled and is available in your portal.",
                action_url="/candidate/assessments",
            )
        )
    elif payload.institution_id is not None:
        inst_user_ids = (
            await db.scalars(
                select(StudentProfile.user_id).where(
                    StudentProfile.institution_id == payload.institution_id
                )
            )
        ).all()
        for uid in inst_user_ids:
            db.add(
                CandidateNotification(
                    user_id=uid,
                    category="ASSIGNMENT",
                    title="New Exam Scheduled",
                    body=f"{assessment.title} has been scheduled for your institution.",
                    action_url="/candidate/assessments",
                )
            )

    db.add(
        AuditEvent(
            actor_user_id=principal.user_id,
            action="ASSIGNMENT_CREATED",
            target_type="assessment_assignment",
            target_id=str(assignment.id),
            request_id=request_id_ctx.get(),
        )
    )
    await db.commit()
    return AssignmentSummary(
        id=assignment.id,
        assessment_id=assignment.assessment_id,
        candidate_user_id=assignment.candidate_user_id,
        institution_id=assignment.institution_id,
        opens_at=assignment.opens_at,
        closes_at=assignment.closes_at,
        attempt_limit=assignment.attempt_limit,
        status=assignment.status,
    )


@router.get("/candidate/assignments", response_model=list[CandidateAssignmentItem])
async def list_candidate_assignments(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> list[CandidateAssignmentItem]:
    """Return published assignments eligible for the authenticated candidate only."""
    if "CANDIDATE" not in principal.roles:
        raise AppError(
            code="FORBIDDEN",
            message="Only candidates can view candidate assignments.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    profile = await db.scalar(
        select(StudentProfile).where(StudentProfile.user_id == principal.user_id)
    )
    inst_id = profile.institution_id if profile else None
    now = datetime.now(UTC)

    eligibility = (
        or_(
            AssessmentAssignment.candidate_user_id == principal.user_id,
            AssessmentAssignment.institution_id == inst_id,
        )
        if inst_id is not None
        else (AssessmentAssignment.candidate_user_id == principal.user_id)
    )

    stmt = (
        select(AssessmentAssignment, Assessment, Subject)
        .join(Assessment, Assessment.id == AssessmentAssignment.assessment_id)
        .join(Subject, Subject.id == Assessment.subject_id)
        .where(
            AssessmentAssignment.status == "PUBLISHED",
            Assessment.status == "PUBLISHED",
            AssessmentAssignment.closes_at > now,
            eligibility,
        )
        .order_by(AssessmentAssignment.opens_at)
    )
    rows = (await db.execute(stmt)).all()
    return [
        CandidateAssignmentItem(
            assignment_id=aa.id,
            assessment_id=a.id,
            title=a.title,
            subject_name=s.name,
            duration_seconds=a.duration_seconds,
            question_count=a.question_count,
            opens_at=aa.opens_at,
            closes_at=aa.closes_at,
            attempt_limit=aa.attempt_limit,
        )
        for aa, a, s in rows
    ]
