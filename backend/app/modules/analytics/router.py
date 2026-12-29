"""Visitor & FingerprintJS analytics endpoints."""

from datetime import UTC, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.auth import AuthenticatedPrincipal, get_current_principal
from app.core.errors import AppError
from app.core.rate_limit import rate_limit
from app.db.session import get_db_session
from app.models import VisitorEvent

router = APIRouter(tags=["analytics"])


class RecordVisitRequest(BaseModel):
    visitor_id: str = Field(min_length=4, max_length=128, pattern=r"^[A-Za-z0-9\-_]+$")
    role_scope: Literal["PUBLIC", "CANDIDATE", "STAFF"] = "PUBLIC"
    path: str = Field(min_length=1, max_length=255, pattern=r"^/[A-Za-z0-9\-._~/%]*$")


class DailyVisitBucket(BaseModel):
    date: str
    visits: int
    unique_visitors: int


class PathStat(BaseModel):
    path: str
    visits: int


class RoleScopeStat(BaseModel):
    role_scope: str
    visits: int


class VisitorAnalyticsResponse(BaseModel):
    total_visits: int
    unique_visitors: int
    candidate_visits: int
    staff_visits: int
    daily: list[DailyVisitBucket]
    top_paths: list[PathStat]
    by_role: list[RoleScopeStat]


@router.post(
    "/analytics/visit",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit(scope="analytics_visit", max_requests=60, window_seconds=60))],
)
async def record_visit(
    payload: RecordVisitRequest,
    request: Request,
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, bool]:
    """Record a FingerprintJS visitor telemetry event only when analytics consent is granted."""
    consent_header = (request.headers.get("X-Exavya-Analytics-Consent") or "").strip().lower()
    if consent_header != "granted":
        return {"ok": False, "skipped": True}

    ua = (request.headers.get("User-Agent") or "")[:250] or None
    db.add(
        VisitorEvent(
            visitor_id=payload.visitor_id.strip(),
            role_scope=payload.role_scope,
            path=payload.path,
            browser_summary=ua,
        )
    )
    await db.commit()
    return {"ok": True}


@router.get("/staff/analytics/visitors", response_model=VisitorAnalyticsResponse)
async def get_visitor_analytics(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> VisitorAnalyticsResponse:
    """Return aggregated visitor and FingerprintJS device analytics for staff."""
    allowed = {"exam:manage", "proctoring:review", "role:assign"}
    if not (principal.permissions & allowed):
        raise AppError(
            code="FORBIDDEN",
            message="Staff permissions are required.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    since = datetime.now(UTC) - timedelta(days=14)
    total_visits, unique_visitors = (
        await db.execute(
            select(
                func.count(VisitorEvent.id),
                func.count(func.distinct(VisitorEvent.visitor_id)),
            ).where(VisitorEvent.created_at >= since)
        )
    ).one()

    ist_day = func.date(func.timezone("Asia/Kolkata", VisitorEvent.created_at))
    daily_rows = (
        await db.execute(
            select(
                ist_day.label("day"),
                func.count(VisitorEvent.id).label("visits"),
                func.count(func.distinct(VisitorEvent.visitor_id)).label("unique_visitors"),
            )
            .where(VisitorEvent.created_at >= since)
            .group_by(ist_day)
            .order_by(ist_day)
        )
    ).all()

    path_rows = (
        await db.execute(
            select(VisitorEvent.path, func.count(VisitorEvent.id).label("visits"))
            .where(VisitorEvent.created_at >= since)
            .group_by(VisitorEvent.path)
            .order_by(desc("visits"))
            .limit(8)
        )
    ).all()

    role_rows = (
        await db.execute(
            select(VisitorEvent.role_scope, func.count(VisitorEvent.id).label("visits"))
            .where(VisitorEvent.created_at >= since)
            .group_by(VisitorEvent.role_scope)
            .order_by(desc("visits"))
        )
    ).all()

    daily = [
        DailyVisitBucket(
            date=str(row.day),
            visits=int(row.visits),
            unique_visitors=int(row.unique_visitors),
        )
        for row in daily_rows
    ]
    top_paths = [PathStat(path=str(row.path), visits=int(row.visits)) for row in path_rows]
    by_role = [
        RoleScopeStat(role_scope=str(row.role_scope), visits=int(row.visits))
        for row in role_rows
    ]
    role_counts = {item.role_scope: item.visits for item in by_role}

    return VisitorAnalyticsResponse(
        total_visits=int(total_visits or 0),
        unique_visitors=int(unique_visitors or 0),
        candidate_visits=role_counts.get("CANDIDATE", 0),
        staff_visits=role_counts.get("STAFF", 0),
        daily=daily,
        top_paths=top_paths,
        by_role=by_role,
    )
