"""Candidate dashboard endpoints for attempts, notifications, readiness, and appeals."""

from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends, status
from sqlalchemy import desc, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.auth import AuthenticatedPrincipal, get_current_principal, verify_csrf
from app.core.errors import AppError
from app.db.session import get_db_session
from app.models import (
    Assessment,
    AssessmentAssignment,
    AttemptResult,
    CandidateAppeal,
    CandidateNotification,
    ConsentRecord,
    ExamAttempt,
    Institution,
    ProctoringSession,
    ReviewCase,
    StudentProfile,
    Subject,
    User,
)
from app.modules.candidate_dashboard.schemas import (
    CandidateAnalyticsResponse,
    CandidateAppealItem,
    CandidateAttemptItem,
    CandidateNotificationItem,
    CandidateNotificationsResponse,
    CandidateReadinessSummary,
    CandidateSubjectAnalyticsItem,
)

router = APIRouter(prefix="/candidate", tags=["candidate-dashboard"])


def _require_candidate(principal: AuthenticatedPrincipal) -> None:
    if "CANDIDATE" not in principal.roles:
        raise AppError(
            code="FORBIDDEN",
            message="Only candidates can access candidate dashboard resources.",
            status_code=status.HTTP_403_FORBIDDEN,
        )


@router.get("/attempts", response_model=list[CandidateAttemptItem])
async def list_candidate_attempts(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> list[CandidateAttemptItem]:
    """Return the authenticated candidate's exam attempts, results, and review status."""
    _require_candidate(principal)

    stmt = (
        select(
            ExamAttempt,
            Assessment,
            Subject,
            AttemptResult,
            ReviewCase,
        )
        .join(AssessmentAssignment, AssessmentAssignment.id == ExamAttempt.assignment_id)
        .join(Assessment, Assessment.id == AssessmentAssignment.assessment_id)
        .join(Subject, Subject.id == Assessment.subject_id)
        .outerjoin(AttemptResult, AttemptResult.attempt_id == ExamAttempt.id)
        .outerjoin(ReviewCase, ReviewCase.attempt_id == ExamAttempt.id)
        .where(ExamAttempt.candidate_user_id == principal.user_id)
        .order_by(desc(ExamAttempt.started_at))
        .limit(50)
    )
    rows = (await db.execute(stmt)).all()

    items: list[CandidateAttemptItem] = []
    for attempt, assessment, subject, result, review in rows:
        is_released = result is not None and result.release_status == "RELEASED"
        items.append(
            CandidateAttemptItem(
                attempt_id=attempt.id,
                assignment_id=attempt.assignment_id,
                assessment_id=assessment.id,
                assessment_title=assessment.title,
                subject_name=subject.name,
                status=attempt.status,
                started_at=attempt.started_at,
                expires_at=attempt.expires_at,
                submitted_at=attempt.submitted_at,
                warning_count=attempt.warning_count,
                score=result.score if is_released else None,
                max_score=result.max_score if is_released else None,
                release_status=result.release_status if result is not None else None,
                review_status=review.status if review is not None else None,
            )
        )
    return items


@router.get("/notifications", response_model=CandidateNotificationsResponse)
async def list_candidate_notifications(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> CandidateNotificationsResponse:
    """Return persistent notifications and unread count for the authenticated user."""
    rows = (
        await db.scalars(
            select(CandidateNotification)
            .where(CandidateNotification.user_id == principal.user_id)
            .order_by(desc(CandidateNotification.created_at))
            .limit(30)
        )
    ).all()

    unread_count = sum(1 for row in rows if not row.is_read)
    return CandidateNotificationsResponse(
        unread_count=unread_count,
        items=[
            CandidateNotificationItem(
                id=row.id,
                category=row.category,
                title=row.title,
                body=row.body,
                action_url=row.action_url,
                is_read=row.is_read,
                created_at=row.created_at,
            )
            for row in rows
        ],
    )


@router.patch(
    "/notifications/{notification_id}/read",
    response_model=CandidateNotificationItem,
    dependencies=[Depends(verify_csrf)],
)
async def mark_notification_read(
    notification_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> CandidateNotificationItem:
    """Mark a single notification as read for its owner."""
    notif = await db.scalar(
        select(CandidateNotification).where(
            CandidateNotification.id == notification_id,
            CandidateNotification.user_id == principal.user_id,
        )
    )
    if notif is None:
        raise AppError(
            code="NOTIFICATION_NOT_FOUND",
            message="Notification not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    if not notif.is_read:
        notif.is_read = True
        notif.read_at = datetime.now(UTC)
        await db.commit()
        await db.refresh(notif)

    return CandidateNotificationItem(
        id=notif.id,
        category=notif.category,
        title=notif.title,
        body=notif.body,
        action_url=notif.action_url,
        is_read=notif.is_read,
        created_at=notif.created_at,
    )


@router.delete(
    "/notifications/{notification_id}",
    dependencies=[Depends(verify_csrf)],
)
async def delete_notification(
    notification_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, bool]:
    """Permanently delete a notification owned by the authenticated candidate."""
    notif = await db.scalar(
        select(CandidateNotification).where(
            CandidateNotification.id == notification_id,
            CandidateNotification.user_id == principal.user_id,
        )
    )
    if notif is None:
        raise AppError(
            code="NOTIFICATION_NOT_FOUND",
            message="Notification not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    await db.delete(notif)
    await db.commit()
    return {"deleted": True}


@router.post(
    "/notifications/read-all",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(verify_csrf)],
)
async def mark_all_notifications_read(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> None:
    """Mark all unread notifications as read for the authenticated user."""
    now = datetime.now(UTC)
    await db.execute(
        update(CandidateNotification)
        .where(
            CandidateNotification.user_id == principal.user_id,
            CandidateNotification.is_read.is_(False),
        )
        .values(is_read=True, read_at=now)
    )
    await db.commit()


@router.get("/readiness-summary", response_model=CandidateReadinessSummary)
async def get_readiness_summary(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> CandidateReadinessSummary:
    """Return institution verification, consent, and latest proctoring readiness summary."""
    _require_candidate(principal)

    user = await db.scalar(select(User).where(User.id == principal.user_id))
    profile = await db.scalar(
        select(StudentProfile).where(StudentProfile.user_id == principal.user_id)
    )
    institution = None
    if profile is not None and profile.institution_id is not None:
        institution = await db.scalar(
            select(Institution).where(Institution.id == profile.institution_id)
        )

    latest_consent = await db.scalar(
        select(ConsentRecord)
        .where(
            ConsentRecord.user_id == principal.user_id,
            ConsentRecord.withdrawn_at.is_(None),
        )
        .order_by(desc(ConsentRecord.accepted_at))
        .limit(1)
    )
    latest_proctoring = await db.scalar(
        select(ProctoringSession)
        .join(ExamAttempt, ExamAttempt.id == ProctoringSession.attempt_id)
        .where(ExamAttempt.candidate_user_id == principal.user_id)
        .order_by(desc(ProctoringSession.started_at))
        .limit(1)
    )

    return CandidateReadinessSummary(
        account_status=user.account_status if user is not None else "ACTIVE",
        email_verified=bool(user is not None and user.email_verified_at is not None),
        institution_name=institution.canonical_name if institution is not None else None,
        institution_code=institution.state_code if institution is not None else None,
        programme=profile.programme if profile is not None else None,
        latest_consent_version=latest_consent.notice_version if latest_consent is not None else None,
        consent_accepted_at=latest_consent.accepted_at if latest_consent is not None else None,
        latest_proctoring_browser_mode=(
            latest_proctoring.browser_mode if latest_proctoring is not None else None
        ),
        latest_camera_state=latest_proctoring.camera_state if latest_proctoring is not None else None,
        latest_microphone_state=(
            latest_proctoring.microphone_state if latest_proctoring is not None else None
        ),
    )


@router.get("/appeals", response_model=list[CandidateAppealItem])
async def list_candidate_appeals(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> list[CandidateAppealItem]:
    """Return appeals submitted by the authenticated candidate."""
    _require_candidate(principal)

    stmt = (
        select(CandidateAppeal, Assessment)
        .join(ExamAttempt, ExamAttempt.id == CandidateAppeal.attempt_id)
        .join(AssessmentAssignment, AssessmentAssignment.id == ExamAttempt.assignment_id)
        .join(Assessment, Assessment.id == AssessmentAssignment.assessment_id)
        .where(CandidateAppeal.candidate_user_id == principal.user_id)
        .order_by(desc(CandidateAppeal.created_at))
        .limit(30)
    )
    rows = (await db.execute(stmt)).all()
    return [
        CandidateAppealItem(
            id=appeal.id,
            attempt_id=appeal.attempt_id,
            assessment_title=assessment.title,
            reason=appeal.reason,
            status=appeal.status,
            resolution=appeal.resolution,
            created_at=appeal.created_at,
        )
        for appeal, assessment in rows
    ]


@router.get("/analytics", response_model=CandidateAnalyticsResponse)
async def get_candidate_analytics(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> CandidateAnalyticsResponse:
    """Return subject-wise performance analytics strictly for RELEASED results."""
    _require_candidate(principal)

    stmt = (
        select(AttemptResult, Subject)
        .join(ExamAttempt, ExamAttempt.id == AttemptResult.attempt_id)
        .join(AssessmentAssignment, AssessmentAssignment.id == ExamAttempt.assignment_id)
        .join(Assessment, Assessment.id == AssessmentAssignment.assessment_id)
        .join(Subject, Subject.id == Assessment.subject_id)
        .where(
            ExamAttempt.candidate_user_id == principal.user_id,
            AttemptResult.release_status == "RELEASED",
        )
    )
    rows = (await db.execute(stmt)).all()

    by_subject: dict[str, dict[str, float | int]] = {}
    pct_sum = 0.0
    for res, subj in rows:
        pct = (res.score / res.max_score * 100.0) if res.max_score > 0 else 0.0
        pct_sum += pct
        entry = by_subject.setdefault(
            subj.name,
            {
                "attempts": 0,
                "pct_sum": 0.0,
                "correct": 0,
                "incorrect": 0,
                "unanswered": 0,
            },
        )
        entry["attempts"] = int(entry["attempts"]) + 1
        entry["pct_sum"] = float(entry["pct_sum"]) + pct
        entry["correct"] = int(entry["correct"]) + res.correct_count
        entry["incorrect"] = int(entry["incorrect"]) + res.incorrect_count
        entry["unanswered"] = int(entry["unanswered"]) + res.unanswered_count

    subjects = [
        CandidateSubjectAnalyticsItem(
            subject_name=name,
            attempts_count=int(info["attempts"]),
            average_percentage=round(float(info["pct_sum"]) / int(info["attempts"]), 1),
            total_correct=int(info["correct"]),
            total_incorrect=int(info["incorrect"]),
            total_unanswered=int(info["unanswered"]),
        )
        for name, info in sorted(by_subject.items())
    ]

    released_count = len(rows)
    overall_avg = round(pct_sum / released_count, 1) if released_count > 0 else 0.0
    return CandidateAnalyticsResponse(
        released_count=released_count,
        overall_average_percentage=overall_avg,
        subjects=subjects,
    )
