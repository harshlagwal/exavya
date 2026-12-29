"""Staff-only question bank endpoints under /api/v1/staff."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.auth import AuthenticatedPrincipal, require_permissions, verify_csrf
from app.core.logging import request_id_ctx
from app.db.session import get_db_session
from app.models import QuestionBank
from app.modules.question_bank import service
from app.modules.question_bank.schemas import (
    CreateQuestionBankRequest,
    CreateQuestionVersionRequest,
    QuestionBankItem,
    QuestionVersionSummary,
)

router = APIRouter(prefix="/staff", tags=["question_bank"])
require_question_write = require_permissions("question:write")


@router.get("/question-banks", response_model=list[QuestionBankItem])
async def list_question_banks(
    limit: int = Query(default=50, ge=1, le=100),
    _principal: AuthenticatedPrincipal = Depends(require_question_write),
    db: AsyncSession = Depends(get_db_session),
) -> list[QuestionBankItem]:
    """List question banks for authorised question authors."""
    rows = (await db.execute(select(QuestionBank).limit(limit))).scalars().all()
    return [
        QuestionBankItem(id=r.id, subject_id=r.subject_id, name=r.name, status=r.status)
        for r in rows
    ]


@router.post(
    "/question-banks",
    response_model=QuestionBankItem,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
async def create_question_bank(
    payload: CreateQuestionBankRequest,
    principal: AuthenticatedPrincipal = Depends(require_question_write),
    db: AsyncSession = Depends(get_db_session),
) -> QuestionBankItem:
    """Create a question bank."""
    bank = await service.create_question_bank(
        db,
        payload=payload,
        actor_user_id=principal.user_id,
        request_id=request_id_ctx.get(),
    )
    return QuestionBankItem(
        id=bank.id, subject_id=bank.subject_id, name=bank.name, status=bank.status
    )


@router.post(
    "/question-banks/{bank_id}/questions",
    response_model=QuestionVersionSummary,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
async def create_question(
    bank_id: UUID,
    payload: CreateQuestionVersionRequest,
    principal: AuthenticatedPrincipal = Depends(require_question_write),
    db: AsyncSession = Depends(get_db_session),
) -> QuestionVersionSummary:
    """Create a new question (version 1) with options and private answer key."""
    question, version = await service.create_question(
        db,
        bank_id=bank_id,
        payload=payload,
        actor_user_id=principal.user_id,
        request_id=request_id_ctx.get(),
    )
    return QuestionVersionSummary(
        question_id=question.id,
        version_id=version.id,
        version_no=version.version_no,
        difficulty=version.difficulty,
        is_published=version.is_published,
        question_status=question.status,
    )


@router.post(
    "/questions/{question_id}/versions",
    response_model=QuestionVersionSummary,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
async def create_question_version(
    question_id: UUID,
    payload: CreateQuestionVersionRequest,
    principal: AuthenticatedPrincipal = Depends(require_question_write),
    db: AsyncSession = Depends(get_db_session),
) -> QuestionVersionSummary:
    """Create a new immutable version of an existing question."""
    question, version = await service.create_new_question_version(
        db,
        question_id=question_id,
        payload=payload,
        actor_user_id=principal.user_id,
        request_id=request_id_ctx.get(),
    )
    return QuestionVersionSummary(
        question_id=question.id,
        version_id=version.id,
        version_no=version.version_no,
        difficulty=version.difficulty,
        is_published=version.is_published,
        question_status=question.status,
    )


@router.post(
    "/questions/{question_id}/publish",
    response_model=QuestionVersionSummary,
    dependencies=[Depends(verify_csrf)],
)
async def publish_question(
    question_id: UUID,
    principal: AuthenticatedPrincipal = Depends(require_question_write),
    db: AsyncSession = Depends(get_db_session),
) -> QuestionVersionSummary:
    """Publish the current version of a question."""
    question, version = await service.publish_question(
        db,
        question_id=question_id,
        actor_user_id=principal.user_id,
        request_id=request_id_ctx.get(),
    )
    return QuestionVersionSummary(
        question_id=question.id,
        version_id=version.id,
        version_no=version.version_no,
        difficulty=version.difficulty,
        is_published=version.is_published,
        question_status=question.status,
    )
