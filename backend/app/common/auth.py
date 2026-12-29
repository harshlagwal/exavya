"""Authentication, CSRF protection, and RBAC permission dependencies."""

import hmac
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import Depends, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.core.security import hash_token
from app.db.session import get_db_session
from app.models import Permission, Role, RolePermission, Session, User, UserRole


@dataclass(frozen=True, slots=True)
class AuthenticatedPrincipal:
    """Server-verified identity, roles, and permissions for the current request."""

    user_id: UUID
    session_id: UUID
    email: str
    roles: frozenset[str]
    permissions: frozenset[str]


async def get_current_principal(
    request: Request,
    db: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> AuthenticatedPrincipal:
    """Authenticate opaque session cookie against private.sessions and app.users."""
    raw_token = request.cookies.get(settings.session_cookie_name)
    if not raw_token:
        raise AppError(
            code="UNAUTHENTICATED",
            message="Authentication required.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    token_digest = hash_token(raw_token)
    now = datetime.now(UTC)

    stmt = (
        select(Session, User)
        .join(User, User.id == Session.user_id)
        .where(Session.token_hash == token_digest)
    )
    row = (await db.execute(stmt)).first()
    if row is None:
        raise AppError(
            code="UNAUTHENTICATED",
            message="Authentication required.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    session_obj, user = row
    if session_obj.revoked_at is not None or session_obj.expires_at <= now:
        raise AppError(
            code="SESSION_EXPIRED",
            message="Session has expired or been revoked.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    role_rows = (
        await db.execute(
            select(Role.code)
            .join(UserRole, UserRole.role_id == Role.id)
            .where(UserRole.user_id == user.id)
        )
    ).scalars().all()
    roles = frozenset(role_rows)

    is_staff = bool(roles - {"CANDIDATE"})
    idle_limit = (
        settings.staff_session_idle_timeout_seconds
        if is_staff
        else settings.session_idle_timeout_seconds
    )
    if session_obj.last_seen_at + timedelta(seconds=idle_limit) <= now:
        raise AppError(
            code="SESSION_EXPIRED",
            message="Session timed out due to inactivity.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    if user.account_status != "ACTIVE":
        raise AppError(
            code="ACCOUNT_INACTIVE",
            message="Account is not active.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    perm_rows = (
        await db.execute(
            select(Permission.code)
            .join(RolePermission, RolePermission.permission_id == Permission.id)
            .join(UserRole, UserRole.role_id == RolePermission.role_id)
            .where(UserRole.user_id == user.id)
        )
    ).scalars().all()

    session_obj.last_seen_at = now
    await db.commit()

    return AuthenticatedPrincipal(
        user_id=user.id,
        session_id=session_obj.id,
        email=user.email_normalized,
        roles=roles,
        permissions=frozenset(perm_rows),
    )


def verify_csrf(
    request: Request,
    settings: Settings = Depends(get_settings),
) -> None:
    """Enforce CSRF double-submit token and Origin check on cookie-authenticated mutations."""
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return

    origin = request.headers.get("Origin")
    if origin is not None and origin not in settings.cors_origins:
        raise AppError(
            code="CSRF_ORIGIN_MISMATCH",
            message="Request origin is not permitted.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    cookie_csrf = request.cookies.get(settings.csrf_cookie_name)
    header_csrf = request.headers.get("X-CSRF-Token")
    if not cookie_csrf or not header_csrf or not hmac.compare_digest(cookie_csrf, header_csrf):
        raise AppError(
            code="CSRF_FAILED",
            message="Invalid or missing CSRF token.",
            status_code=status.HTTP_403_FORBIDDEN,
        )


def require_permissions(
    *required_permissions: str,
) -> Callable[[AuthenticatedPrincipal], Awaitable[AuthenticatedPrincipal]]:
    """Default-deny RBAC guard requiring all specified permissions."""

    async def _guard(
        principal: AuthenticatedPrincipal = Depends(get_current_principal),
    ) -> AuthenticatedPrincipal:
        if not set(required_permissions).issubset(principal.permissions):
            raise AppError(
                code="FORBIDDEN",
                message="You do not have permission to perform this action.",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        return principal

    return _guard
