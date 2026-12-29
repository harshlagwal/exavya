"""Staff audit-event query and audited role-assignment endpoints."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.auth import AuthenticatedPrincipal, require_permissions, verify_csrf
from app.core.errors import AppError
from app.core.logging import request_id_ctx
from app.db.session import get_db_session
from app.models import AuditEvent, Role, User, UserRole
from app.modules.audit.schemas import AssignRolesRequest, AuditEventItem
from app.modules.auth.schemas import MessageResponse
from app.modules.auth.service import ALLOWED_STAFF_ROLES

router = APIRouter(prefix="/staff", tags=["audit"])
require_role_assign = require_permissions("role:assign")


@router.get("/audit-events", response_model=list[AuditEventItem])
async def list_audit_events(
    limit: int = Query(default=50, ge=1, le=100),
    _principal: AuthenticatedPrincipal = Depends(require_role_assign),
    db: AsyncSession = Depends(get_db_session),
) -> list[AuditEventItem]:
    """List recent append-only audit events for authorised administrators."""
    rows = (
        await db.execute(
            select(AuditEvent).order_by(desc(AuditEvent.occurred_at)).limit(limit)
        )
    ).scalars().all()
    return [
        AuditEventItem(
            id=r.id,
            actor_user_id=r.actor_user_id,
            action=r.action,
            target_type=r.target_type,
            target_id=r.target_id,
            occurred_at=r.occurred_at,
            request_id=r.request_id,
            metadata=r.metadata_json,
        )
        for r in rows
    ]


@router.post(
    "/users/{user_id}/roles",
    response_model=MessageResponse,
    dependencies=[Depends(verify_csrf)],
)
async def assign_staff_roles(
    user_id: UUID,
    payload: AssignRolesRequest,
    principal: AuthenticatedPrincipal = Depends(require_role_assign),
    db: AsyncSession = Depends(get_db_session),
) -> MessageResponse:
    """Assign validated staff roles to an existing user with audit logging."""
    requested = set(payload.roles)
    if not requested.issubset(ALLOWED_STAFF_ROLES):
        raise AppError(
            code="INVALID_ROLE_BUNDLE",
            message="One or more requested roles are not valid staff roles.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    target_user = await db.scalar(select(User).where(User.id == user_id))
    if target_user is None:
        raise AppError(
            code="USER_NOT_FOUND",
            message="Target user not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    role_objs = (await db.execute(select(Role).where(Role.code.in_(requested)))).scalars().all()
    for role_obj in role_objs:
        exists = await db.scalar(
            select(UserRole).where(
                UserRole.user_id == target_user.id,
                UserRole.role_id == role_obj.id,
            )
        )
        if exists is None:
            db.add(
                UserRole(
                    user_id=target_user.id,
                    role_id=role_obj.id,
                    assigned_by=principal.user_id,
                )
            )

    db.add(
        AuditEvent(
            actor_user_id=principal.user_id,
            action="STAFF_ROLES_ASSIGNED",
            target_type="user",
            target_id=str(target_user.id),
            request_id=request_id_ctx.get(),
            metadata_json={"roles": sorted(requested)},
        )
    )
    await db.commit()
    return MessageResponse(message="Roles assigned successfully.")
