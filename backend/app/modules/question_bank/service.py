"""Question bank service enforcing immutable question versions and private answer keys."""

from uuid import UUID

from fastapi import status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.models import (
    AuditEvent,
    Question,
    QuestionAnswerKey,
    QuestionBank,
    QuestionOption,
    QuestionVersion,
    Subject,
)
from app.modules.question_bank.schemas import (
    CreateQuestionBankRequest,
    CreateQuestionVersionRequest,
)


async def create_question_bank(
    db: AsyncSession,
    *,
    payload: CreateQuestionBankRequest,
    actor_user_id: UUID,
    request_id: str | None = None,
) -> QuestionBank:
    """Create a question bank for an existing subject."""
    subj = await db.scalar(select(Subject).where(Subject.id == payload.subject_id))
    if subj is None:
        raise AppError(
            code="SUBJECT_NOT_FOUND",
            message="Subject not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    bank = QuestionBank(
        subject_id=payload.subject_id,
        name=payload.name.strip(),
        status="ACTIVE",
        created_by=actor_user_id,
    )
    db.add(bank)
    await db.flush()
    db.add(
        AuditEvent(
            actor_user_id=actor_user_id,
            action="QUESTION_BANK_CREATED",
            target_type="question_bank",
            target_id=str(bank.id),
            request_id=request_id,
        )
    )
    await db.commit()
    return bank


async def _insert_version_with_key(
    db: AsyncSession,
    *,
    question: Question,
    version_no: int,
    payload: CreateQuestionVersionRequest,
) -> QuestionVersion:
    version = QuestionVersion(
        question_id=question.id,
        version_no=version_no,
        question_type=payload.question_type,
        stem_json=payload.stem_json,
        explanation_json=payload.explanation_json,
        difficulty=payload.difficulty,
        is_published=False,
    )
    db.add(version)
    await db.flush()

    correct_option_id: UUID | None = None
    for idx, opt_in in enumerate(payload.options, start=1):
        opt = QuestionOption(
            question_version_id=version.id,
            option_key=opt_in.option_key,
            content_json=opt_in.content_json,
            display_order=idx,
        )
        db.add(opt)
        await db.flush()
        if opt_in.option_key == payload.correct_option_key:
            correct_option_id = opt.id

    if correct_option_id is None:
        raise AppError(
            code="INVALID_CORRECT_OPTION",
            message="correct_option_key did not match any created option.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    db.add(
        QuestionAnswerKey(
            question_version_id=version.id,
            correct_option_id=correct_option_id,
            marks=payload.marks,
            negative_marks=payload.negative_marks,
        )
    )
    question.current_version_id = version.id
    return version


async def create_question(
    db: AsyncSession,
    *,
    bank_id: UUID,
    payload: CreateQuestionVersionRequest,
    actor_user_id: UUID,
    request_id: str | None = None,
) -> tuple[Question, QuestionVersion]:
    """Create a new question (v1) and its private answer key in one transaction."""
    bank = await db.scalar(select(QuestionBank).where(QuestionBank.id == bank_id))
    if bank is None:
        raise AppError(
            code="QUESTION_BANK_NOT_FOUND",
            message="Question bank not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    question = Question(
        question_bank_id=bank.id,
        status="DRAFT",
        created_by=actor_user_id,
    )
    db.add(question)
    await db.flush()

    version = await _insert_version_with_key(db, question=question, version_no=1, payload=payload)
    db.add(
        AuditEvent(
            actor_user_id=actor_user_id,
            action="QUESTION_CREATED",
            target_type="question",
            target_id=str(question.id),
            request_id=request_id,
        )
    )
    await db.commit()
    return question, version


async def create_new_question_version(
    db: AsyncSession,
    *,
    question_id: UUID,
    payload: CreateQuestionVersionRequest,
    actor_user_id: UUID,
    request_id: str | None = None,
) -> tuple[Question, QuestionVersion]:
    """Create a new immutable version without mutating any previously published version."""
    question = await db.scalar(select(Question).where(Question.id == question_id))
    if question is None:
        raise AppError(
            code="QUESTION_NOT_FOUND",
            message="Question not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    max_ver = await db.scalar(
        select(func.max(QuestionVersion.version_no)).where(
            QuestionVersion.question_id == question.id
        )
    )
    next_ver = (max_ver or 0) + 1
    version = await _insert_version_with_key(
        db, question=question, version_no=next_ver, payload=payload
    )

    db.add(
        AuditEvent(
            actor_user_id=actor_user_id,
            action="QUESTION_VERSION_CREATED",
            target_type="question",
            target_id=str(question.id),
            request_id=request_id,
            metadata_json={"version_no": next_ver},
        )
    )
    await db.commit()
    return question, version


async def publish_question(
    db: AsyncSession,
    *,
    question_id: UUID,
    actor_user_id: UUID,
    request_id: str | None = None,
) -> tuple[Question, QuestionVersion]:
    """Publish the current version of a question so it can be drawn in assessments."""
    question = await db.scalar(select(Question).where(Question.id == question_id))
    if question is None or question.current_version_id is None:
        raise AppError(
            code="QUESTION_NOT_FOUND",
            message="Question or current version not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    version = await db.scalar(
        select(QuestionVersion).where(QuestionVersion.id == question.current_version_id)
    )
    if version is None:
        raise AppError(
            code="QUESTION_VERSION_NOT_FOUND",
            message="Current question version not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    version.is_published = True
    question.status = "PUBLISHED"

    db.add(
        AuditEvent(
            actor_user_id=actor_user_id,
            action="QUESTION_PUBLISHED",
            target_type="question",
            target_id=str(question.id),
            request_id=request_id,
            metadata_json={"version_id": str(version.id), "version_no": version.version_no},
        )
    )
    await db.commit()
    return question, version
