"""Subject catalog endpoints for candidates and staff."""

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
from app.models import AuditEvent, Subject
from app.modules.catalog.schemas import CreateSubjectRequest, SubjectItem, UpdateSubjectRequest

router = APIRouter(tags=["catalog"])
require_exam_manage = require_permissions("exam:manage")


@router.get("/subjects", response_model=list[SubjectItem])
async def list_active_subjects(
    limit: int = Query(default=50, ge=1, le=100),
    _principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> list[SubjectItem]:
    """List active subjects available on the platform."""
    rows = (
        await db.execute(
            select(Subject)
            .where(Subject.is_active.is_(True))
            .order_by(Subject.name)
            .limit(limit)
        )
    ).scalars().all()
    return [
        SubjectItem(
            id=r.id,
            code=r.code,
            name=r.name,
            description=r.description,
            is_active=r.is_active,
        )
        for r in rows
    ]


@router.post(
    "/staff/subjects",
    response_model=SubjectItem,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
async def create_subject(
    payload: CreateSubjectRequest,
    principal: AuthenticatedPrincipal = Depends(require_exam_manage),
    db: AsyncSession = Depends(get_db_session),
) -> SubjectItem:
    """Create a new assessment subject."""
    existing = await db.scalar(select(Subject).where(Subject.code == payload.code))
    if existing is not None:
        raise AppError(
            code="SUBJECT_CODE_EXISTS",
            message="A subject with this code already exists.",
            status_code=status.HTTP_409_CONFLICT,
        )

    subject = Subject(
        code=payload.code,
        name=payload.name.strip(),
        description=payload.description.strip() if payload.description else None,
        is_active=True,
    )
    db.add(subject)
    await db.flush()
    db.add(
        AuditEvent(
            actor_user_id=principal.user_id,
            action="SUBJECT_CREATED",
            target_type="subject",
            target_id=str(subject.id),
            request_id=request_id_ctx.get(),
        )
    )
    await db.commit()
    return SubjectItem(
        id=subject.id,
        code=subject.code,
        name=subject.name,
        description=subject.description,
        is_active=subject.is_active,
    )


@router.patch(
    "/staff/subjects/{subject_id}",
    response_model=SubjectItem,
    dependencies=[Depends(verify_csrf)],
)
async def update_subject(
    subject_id: UUID,
    payload: UpdateSubjectRequest,
    principal: AuthenticatedPrincipal = Depends(require_exam_manage),
    db: AsyncSession = Depends(get_db_session),
) -> SubjectItem:
    """Update a subject's metadata or active status."""
    subject = await db.scalar(select(Subject).where(Subject.id == subject_id))
    if subject is None:
        raise AppError(
            code="SUBJECT_NOT_FOUND",
            message="Subject not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    if payload.name is not None:
        subject.name = payload.name.strip()
    if payload.description is not None:
        subject.description = payload.description.strip()
    if payload.is_active is not None:
        subject.is_active = payload.is_active

    db.add(
        AuditEvent(
            actor_user_id=principal.user_id,
            action="SUBJECT_UPDATED",
            target_type="subject",
            target_id=str(subject.id),
            request_id=request_id_ctx.get(),
        )
    )
    await db.commit()
    return SubjectItem(
        id=subject.id,
        code=subject.code,
        name=subject.name,
        description=subject.description,
        is_active=subject.is_active,
    )
