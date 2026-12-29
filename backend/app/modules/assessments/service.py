"""Assessment authoring and publication service."""

from datetime import UTC, datetime
from uuid import UUID

from fastapi import status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.models import Assessment, AssessmentBlueprint, AuditEvent, QuestionBank, Subject
from app.modules.assessments.schemas import CreateAssessmentRequest


async def create_assessment(
    db: AsyncSession,
    *,
    payload: CreateAssessmentRequest,
    actor_user_id: UUID,
    request_id: str | None = None,
) -> Assessment:
    """Create a draft assessment and validate blueprint totals."""
    subject = await db.scalar(select(Subject).where(Subject.id == payload.subject_id))
    if subject is None:
        raise AppError(
            code="SUBJECT_NOT_FOUND",
            message="Subject not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    total_drawn = sum(bp.questions_to_draw for bp in payload.blueprints)
    if total_drawn != payload.question_count:
        raise AppError(
            code="BLUEPRINT_COUNT_MISMATCH",
            message="Sum of blueprint questions_to_draw must equal assessment question_count.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    bank_ids = {bp.question_bank_id for bp in payload.blueprints}
    banks = (
        await db.execute(select(QuestionBank.id).where(QuestionBank.id.in_(bank_ids)))
    ).scalars().all()
    if len(banks) != len(bank_ids):
        raise AppError(
            code="QUESTION_BANK_NOT_FOUND",
            message="One or more referenced question banks were not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    assessment = Assessment(
        subject_id=payload.subject_id,
        title=payload.title.strip(),
        duration_seconds=payload.duration_seconds,
        question_count=payload.question_count,
        pass_mark=payload.pass_mark,
        status="DRAFT",
        created_by=actor_user_id,
    )
    db.add(assessment)
    await db.flush()

    for bp in payload.blueprints:
        db.add(
            AssessmentBlueprint(
                assessment_id=assessment.id,
                question_bank_id=bp.question_bank_id,
                difficulty=bp.difficulty,
                questions_to_draw=bp.questions_to_draw,
                marks_per_question=bp.marks_per_question,
            )
        )

    db.add(
        AuditEvent(
            actor_user_id=actor_user_id,
            action="ASSESSMENT_CREATED",
            target_type="assessment",
            target_id=str(assessment.id),
            request_id=request_id,
        )
    )
    await db.commit()
    return assessment


async def publish_assessment(
    db: AsyncSession,
    *,
    assessment_id: UUID,
    actor_user_id: UUID,
    request_id: str | None = None,
) -> Assessment:
    """Publish a draft assessment after verifying blueprint rules exist."""
    assessment = await db.scalar(select(Assessment).where(Assessment.id == assessment_id))
    if assessment is None:
        raise AppError(
            code="ASSESSMENT_NOT_FOUND",
            message="Assessment not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    blueprints = (
        await db.execute(
            select(AssessmentBlueprint).where(AssessmentBlueprint.assessment_id == assessment.id)
        )
    ).scalars().all()
    if not blueprints or sum(b.questions_to_draw for b in blueprints) != assessment.question_count:
        raise AppError(
            code="INVALID_ASSESSMENT_BLUEPRINT",
            message="Assessment blueprint does not match question_count.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    assessment.status = "PUBLISHED"
    assessment.published_at = datetime.now(UTC)
    db.add(
        AuditEvent(
            actor_user_id=actor_user_id,
            action="ASSESSMENT_PUBLISHED",
            target_type="assessment",
            target_id=str(assessment.id),
            request_id=request_id,
        )
    )
    await db.commit()
    return assessment
