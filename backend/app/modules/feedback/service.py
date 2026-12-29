"""Business logic for candidate feedback, anonymous staff moderation, and public reviews."""

from __future__ import annotations

import re
from datetime import UTC, datetime
from typing import cast
from uuid import UUID

from fastapi import status
from sqlalchemy import and_, desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.auth import AuthenticatedPrincipal
from app.core.errors import AppError
from app.models.attempt import ExamAttempt
from app.models.audit import AuditEvent
from app.models.feedback import CandidateFeedback
from app.models.identity import StudentProfile
from app.models.interview import Interview
from app.modules.feedback.schemas import (
    CandidateFeedbackOut,
    DisplayNameMode,
    FeedbackTargetType,
    HideReasonCategory,
    ModerateFeedbackRequest,
    ModerationStatus,
    PublicFeedbackSummaryOut,
    PublicReviewItemOut,
    RatingBucket,
    StaffFeedbackItemOut,
    StaffFeedbackSummaryOut,
    SubmitFeedbackRequest,
    UpdateFeedbackPermissionRequest,
)

SUBMITTED_ATTEMPT_STATUSES = {
    "SUBMITTED",
    "TIMED_OUT",
    "AUTO_SUBMITTED",
    "GRADED",
    "UNDER_REVIEW",
    "FINAL",
}
FINISHED_INTERVIEW_STATUSES = {"AI_REVIEW_READY", "STAFF_REVIEW", "PUBLISHED"}
MIN_DISTINCT_CANDIDATES_PUBLIC = 5

_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b")
_PHONE_RE = re.compile(r"(?:\+?\d[\d\s\-().]{7,}\d)")


def detect_pii(comment: str | None) -> bool:
    """Return True if a comment appears to contain an email address or phone number."""
    if not comment:
        return False
    return bool(_EMAIL_RE.search(comment) or _PHONE_RE.search(comment))


def _is_staff(principal: AuthenticatedPrincipal) -> bool:
    staff_roles = {"SUPER_ADMIN", "EXAM_MANAGER", "PROCTOR", "REVIEWER"}
    return bool(principal.roles & staff_roles)


def _to_candidate_out(row: CandidateFeedback) -> CandidateFeedbackOut:
    return CandidateFeedbackOut(
        id=row.id,
        target_type=cast(FeedbackTargetType, row.target_type),
        target_id=row.target_id,
        overall_rating=row.overall_rating,
        sub_rating_1=row.sub_rating_1,
        sub_rating_2=row.sub_rating_2,
        sub_rating_3=row.sub_rating_3,
        comment=row.comment,
        publish_permission=row.publish_permission,
        display_name_mode=cast(DisplayNameMode, row.display_name_mode),
        moderation_status=cast(ModerationStatus, row.moderation_status),
        created_at=row.created_at,
    )


async def _verify_target_eligible_and_owned(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    target_type: str,
    target_id: UUID,
) -> None:
    if target_type == "EXAM":
        attempt = (
            await db.execute(select(ExamAttempt).where(ExamAttempt.id == target_id))
        ).scalar_one_or_none()
        if attempt is None:
            raise AppError(code="NOT_FOUND", message="Exam attempt not found.", status_code=404)
        if attempt.candidate_user_id != principal.user_id:
            raise AppError(code="FORBIDDEN", message="Not your exam attempt.", status_code=403)
        if attempt.status not in SUBMITTED_ATTEMPT_STATUSES:
            raise AppError(
                code="INVALID_STATE",
                message="Feedback is only available after an exam is submitted.",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
    else:
        interview = (
            await db.execute(select(Interview).where(Interview.id == target_id))
        ).scalar_one_or_none()
        if interview is None:
            raise AppError(code="NOT_FOUND", message="Interview not found.", status_code=404)
        if interview.user_id != principal.user_id:
            raise AppError(code="FORBIDDEN", message="Not your interview.", status_code=403)
        if interview.status not in FINISHED_INTERVIEW_STATUSES:
            raise AppError(
                code="INVALID_STATE",
                message="Feedback is only available after an AI interview is completed.",
                status_code=status.HTTP_400_BAD_REQUEST,
            )


async def _resolve_first_name(db: AsyncSession, user_id: UUID) -> str | None:
    profile = (
        await db.execute(select(StudentProfile).where(StudentProfile.user_id == user_id))
    ).scalar_one_or_none()
    if profile and profile.full_name:
        first = profile.full_name.strip().split(" ", 1)[0]
        if first:
            return first[:64]
    return None


async def get_my_feedback_for_target(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    target_type: str,
    target_id: UUID,
) -> CandidateFeedbackOut | None:
    await _verify_target_eligible_and_owned(db, principal, target_type, target_id)
    row = (
        await db.execute(
            select(CandidateFeedback).where(
                CandidateFeedback.target_type == target_type,
                CandidateFeedback.target_id == target_id,
                CandidateFeedback.user_id == principal.user_id,
            )
        )
    ).scalar_one_or_none()
    return _to_candidate_out(row) if row else None


async def submit_feedback(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    payload: SubmitFeedbackRequest,
) -> CandidateFeedbackOut:
    await _verify_target_eligible_and_owned(db, principal, payload.target_type, payload.target_id)

    existing = (
        await db.execute(
            select(CandidateFeedback).where(
                CandidateFeedback.target_type == payload.target_type,
                CandidateFeedback.target_id == payload.target_id,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise AppError(
            code="FEEDBACK_EXISTS",
            message="Feedback has already been submitted for this session.",
            status_code=status.HTTP_409_CONFLICT,
        )

    first_name = (
        await _resolve_first_name(db, principal.user_id)
        if payload.publish_permission and payload.display_name_mode == "FIRST_NAME"
        else None
    )
    row = CandidateFeedback(
        user_id=principal.user_id,
        target_type=payload.target_type,
        target_id=payload.target_id,
        overall_rating=payload.overall_rating,
        sub_rating_1=payload.sub_rating_1,
        sub_rating_2=payload.sub_rating_2,
        sub_rating_3=payload.sub_rating_3,
        comment=payload.comment,
        publish_permission=payload.publish_permission,
        display_name_mode=payload.display_name_mode,
        first_name_snapshot=first_name,
        moderation_status="PENDING",
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _to_candidate_out(row)


async def update_feedback_permission(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    feedback_id: UUID,
    payload: UpdateFeedbackPermissionRequest,
) -> CandidateFeedbackOut:
    row = (
        await db.execute(select(CandidateFeedback).where(CandidateFeedback.id == feedback_id))
    ).scalar_one_or_none()
    if row is None:
        raise AppError(code="NOT_FOUND", message="Feedback not found.", status_code=404)
    if row.user_id != principal.user_id:
        raise AppError(code="FORBIDDEN", message="Not your feedback.", status_code=403)

    re_enabled = (not row.publish_permission) and payload.publish_permission
    name_mode_changed = row.display_name_mode != payload.display_name_mode

    row.publish_permission = payload.publish_permission
    row.display_name_mode = payload.display_name_mode

    if not payload.publish_permission:
        row.first_name_snapshot = None
    elif payload.display_name_mode == "FIRST_NAME":
        row.first_name_snapshot = await _resolve_first_name(db, principal.user_id)
    else:
        row.first_name_snapshot = None

    # Requirement #2: Re-enabling permission or changing display name mode resets status to PENDING.
    if re_enabled or name_mode_changed:
        row.moderation_status = "PENDING"
        row.moderation_reason = None
        row.moderated_by = None
        row.moderated_at = None

    db.add(
        AuditEvent(
            actor_user_id=principal.user_id,
            action="FEEDBACK_PERMISSION_UPDATED",
            target_type="candidate_feedback",
            target_id=str(row.id),
            metadata_json={
                "publish_permission": payload.publish_permission,
                "display_name_mode": payload.display_name_mode,
                "reset_to_pending": re_enabled or name_mode_changed,
            },
        )
    )
    await db.commit()
    await db.refresh(row)
    return _to_candidate_out(row)


async def list_staff_feedback(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    *,
    target_type: str | None = None,
    moderation_status: str | None = None,
    from_date: datetime | None = None,
    to_date: datetime | None = None,
    limit: int = 25,
    offset: int = 0,
) -> StaffFeedbackSummaryOut:
    if not _is_staff(principal):
        raise AppError(code="FORBIDDEN", message="Staff access required.", status_code=403)

    # Aggregate across ALL submitted ratings (never biased by moderation or permission).
    agg = (
        await db.execute(
            select(
                func.coalesce(func.avg(CandidateFeedback.overall_rating), 0.0),
                func.count(CandidateFeedback.id),
                func.count(func.distinct(CandidateFeedback.user_id)),
            )
        )
    ).one()
    avg_rating = round(float(agg[0] or 0.0), 2)
    total_ratings = agg[1] or 0
    distinct_candidates = agg[2] or 0

    dist_rows = (
        await db.execute(
            select(CandidateFeedback.overall_rating, func.count(CandidateFeedback.id)).group_by(
                CandidateFeedback.overall_rating
            )
        )
    ).all()
    dist_map = {r: c for r, c in dist_rows}
    distribution = [RatingBucket(rating=i, count=dist_map.get(i, 0)) for i in range(1, 6)]

    conditions = []
    if target_type in {"EXAM", "INTERVIEW"}:
        conditions.append(CandidateFeedback.target_type == target_type)
    if moderation_status in {"PENDING", "APPROVED", "HIDDEN"}:
        conditions.append(CandidateFeedback.moderation_status == moderation_status)
    if from_date is not None:
        conditions.append(CandidateFeedback.created_at >= from_date)
    if to_date is not None:
        conditions.append(CandidateFeedback.created_at <= to_date)

    where_clause = and_(*conditions) if conditions else None
    count_stmt = select(func.count(CandidateFeedback.id))
    list_stmt = select(CandidateFeedback).order_by(desc(CandidateFeedback.created_at))
    if where_clause is not None:
        count_stmt = count_stmt.where(where_clause)
        list_stmt = list_stmt.where(where_clause)

    total_filtered = (await db.execute(count_stmt)).scalar() or 0
    rows = (await db.execute(list_stmt.limit(limit).offset(offset))).scalars().all()

    items = [
        StaffFeedbackItemOut(
            id=r.id,
            target_type=cast(FeedbackTargetType, r.target_type),
            overall_rating=r.overall_rating,
            sub_rating_1=r.sub_rating_1,
            sub_rating_2=r.sub_rating_2,
            sub_rating_3=r.sub_rating_3,
            comment=r.comment,
            contains_pii=detect_pii(r.comment),
            publish_permission=r.publish_permission,
            moderation_status=cast(ModerationStatus, r.moderation_status),
            moderation_reason=cast(HideReasonCategory | None, r.moderation_reason),
            created_at=r.created_at,
            moderated_at=r.moderated_at,
        )
        for r in rows
    ]
    return StaffFeedbackSummaryOut(
        average_rating=avg_rating,
        total_ratings=total_ratings,
        distinct_candidates=distinct_candidates,
        distribution=distribution,
        items=items,
        total_filtered=total_filtered,
    )


async def moderate_feedback(
    db: AsyncSession,
    principal: AuthenticatedPrincipal,
    feedback_id: UUID,
    payload: ModerateFeedbackRequest,
) -> StaffFeedbackItemOut:
    if not _is_staff(principal):
        raise AppError(code="FORBIDDEN", message="Staff access required.", status_code=403)

    row = (
        await db.execute(select(CandidateFeedback).where(CandidateFeedback.id == feedback_id))
    ).scalar_one_or_none()
    if row is None:
        raise AppError(code="NOT_FOUND", message="Feedback not found.", status_code=404)

    if payload.action == "HIDE":
        if payload.reason is None:
            raise AppError(
                code="REASON_REQUIRED",
                message="A valid hide category (ABUSE, SPAM, PERSONAL_INFO, or IRRELEVANT) is required.",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        row.moderation_status = "HIDDEN"
        row.moderation_reason = payload.reason
    elif payload.action == "APPROVE":
        row.moderation_status = "APPROVED"
        row.moderation_reason = None
    else:
        row.moderation_status = "PENDING"
        row.moderation_reason = None

    row.moderated_by = principal.user_id
    row.moderated_at = datetime.now(UTC)

    db.add(
        AuditEvent(
            actor_user_id=principal.user_id,
            action=f"FEEDBACK_{payload.action}",
            target_type="candidate_feedback",
            target_id=str(row.id),
            metadata_json={
                "action": payload.action,
                "reason": payload.reason,
                "new_status": row.moderation_status,
            },
        )
    )
    await db.commit()
    await db.refresh(row)

    return StaffFeedbackItemOut(
        id=row.id,
        target_type=cast(FeedbackTargetType, row.target_type),
        overall_rating=row.overall_rating,
        sub_rating_1=row.sub_rating_1,
        sub_rating_2=row.sub_rating_2,
        sub_rating_3=row.sub_rating_3,
        comment=row.comment,
        contains_pii=detect_pii(row.comment),
        publish_permission=row.publish_permission,
        moderation_status=cast(ModerationStatus, row.moderation_status),
        moderation_reason=payload.reason if payload.action == "HIDE" else None,
        created_at=row.created_at,
        moderated_at=row.moderated_at,
    )


async def get_public_feedback(
    db: AsyncSession,
    *,
    limit: int = 6,
    offset: int = 0,
) -> PublicFeedbackSummaryOut:
    # Aggregate across ALL submitted ratings (including low & hidden comments).
    agg = (
        await db.execute(
            select(
                func.coalesce(func.avg(CandidateFeedback.overall_rating), 0.0),
                func.count(CandidateFeedback.id),
                func.count(func.distinct(CandidateFeedback.user_id)),
            )
        )
    ).one()
    avg_rating = round(float(agg[0] or 0.0), 2)
    total_ratings = agg[1] or 0
    distinct_candidates = agg[2] or 0

    # Requirement #5: Unlock ONLY once at least 5 DIFFERENT candidates have rated.
    if distinct_candidates < MIN_DISTINCT_CANDIDATES_PUBLIC:
        return PublicFeedbackSummaryOut(
            visible=False,
            average_rating=0.0,
            total_ratings=0,
            distinct_candidates=distinct_candidates,
            reviews=[],
            has_more=False,
        )

    capped_limit = max(1, min(limit, 6))
    # Requirement #6: Only approved + permitted reviews that have a non-empty comment.
    base_filter = and_(
        CandidateFeedback.publish_permission.is_(True),
        CandidateFeedback.moderation_status == "APPROVED",
        CandidateFeedback.comment.is_not(None),
        func.length(func.trim(CandidateFeedback.comment)) > 0,
    )
    rows = (
        await db.execute(
            select(CandidateFeedback)
            .where(base_filter)
            .order_by(desc(CandidateFeedback.created_at))
            .limit(capped_limit + 1)
            .offset(offset)
        )
    ).scalars().all()

    has_more = len(rows) > capped_limit
    page_rows = rows[:capped_limit]
    reviews = [
        PublicReviewItemOut(
            display_label=(
                r.first_name_snapshot
                if r.display_name_mode == "FIRST_NAME" and r.first_name_snapshot
                else "Verified candidate"
            ),
            target_type=cast(FeedbackTargetType, r.target_type),
            overall_rating=r.overall_rating,
            comment=(r.comment or "").strip(),
            created_at=r.created_at.strftime("%b %Y"),
        )
        for r in page_rows
    ]
    return PublicFeedbackSummaryOut(
        visible=True,
        average_rating=avg_rating,
        total_ratings=total_ratings,
        distinct_candidates=distinct_candidates,
        reviews=reviews,
        has_more=has_more,
    )
