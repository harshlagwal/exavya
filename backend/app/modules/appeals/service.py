"""Service layer for Phase 5 Candidate Appeals & Staff Resolution."""

from __future__ import annotations

from datetime import UTC, date, datetime, time
from typing import Any
from uuid import UUID, uuid4

from fastapi import status
from sqlalchemy import desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.models import (
    Assessment,
    AssessmentAssignment,
    AttemptResult,
    AuditEvent,
    CandidateAppeal,
    CandidateExaminationReport,
    CandidateNotification,
    EvidenceObject,
    ExamAttempt,
    ProctoringEvent,
    ReviewCase,
    StudentProfile,
    Subject,
    User,
)
from app.modules.appeals.schemas import (
    CandidateAppealDetailItem,
    DecideAppealPayload,
    ProvideAppealInfoRequest,
    RequestAppealInfoPayload,
    StaffAppealDossierResponse,
    StaffAppealQueueItem,
    StaffAppealsListResponse,
    StaffAppealsSummary,
    SubmitReportAppealRequest,
)

ACTIVE_APPEAL_STATUSES = ("OPEN", "SUBMITTED", "UNDER_REVIEW", "REQUEST_MORE_INFORMATION")
FINAL_APPEAL_STATUSES = ("RESOLVED", "UPHELD", "DISMISSED")


def _append_history(
    existing: list[dict[str, Any]] | None,
    *,
    from_status: str | None,
    to_status: str,
    actor_user_id: UUID,
    note: str,
    now: datetime,
) -> list[dict[str, Any]]:
    history = list(existing or [])
    history.append(
        {
            "from_status": from_status,
            "to_status": to_status,
            "actor_user_id": str(actor_user_id),
            "note": note,
            "timestamp": now.isoformat(),
        }
    )
    return history


def _to_candidate_detail(
    appeal: CandidateAppeal, assessment_title: str
) -> CandidateAppealDetailItem:
    return CandidateAppealDetailItem(
        id=appeal.id,
        attempt_id=appeal.attempt_id,
        report_id=appeal.report_id,
        report_version=appeal.report_version,
        assessment_title=assessment_title,
        appeal_category=appeal.appeal_category,
        reason=appeal.reason,
        incident_references=list(appeal.incident_references or []),
        status=appeal.status,
        decision=appeal.decision,
        decision_explanation=appeal.decision_explanation or appeal.resolution,
        info_request_prompt=appeal.info_request_prompt,
        candidate_additional_info=appeal.candidate_additional_info,
        status_history=list(appeal.status_history or []),
        resolved_at=appeal.resolved_at,
        created_at=appeal.created_at,
    )


async def _notify_candidate_safe(
    db: AsyncSession,
    *,
    user_id: UUID,
    title: str,
    body: str,
    action_url: str = "/candidate/appeals",
) -> None:
    try:
        db.add(
            CandidateNotification(
                user_id=user_id,
                category="APPEAL",
                title=title,
                body=body,
                action_url=action_url,
            )
        )
        await db.commit()
    except Exception:
        await db.rollback()


async def submit_report_appeal(
    db: AsyncSession,
    *,
    candidate_user_id: UUID,
    payload: SubmitReportAppealRequest,
    request_id: str | None = None,
) -> CandidateAppealDetailItem:
    """Submit a candidate appeal strictly against their own PUBLISHED, non-revoked report."""
    if payload.idempotency_key:
        existing_idem = await db.scalar(
            select(CandidateAppeal).where(
                CandidateAppeal.candidate_user_id == candidate_user_id,
                CandidateAppeal.idempotency_key == payload.idempotency_key,
            )
        )
        if existing_idem is not None:
            assessment = await db.scalar(
                select(Assessment)
                .join(AssessmentAssignment, AssessmentAssignment.assessment_id == Assessment.id)
                .join(ExamAttempt, ExamAttempt.assignment_id == AssessmentAssignment.id)
                .where(ExamAttempt.id == existing_idem.attempt_id)
            )
            return _to_candidate_detail(
                existing_idem, assessment.title if assessment else "Assessment"
            )

    report = await db.scalar(
        select(CandidateExaminationReport).where(
            CandidateExaminationReport.id == payload.report_id,
            CandidateExaminationReport.candidate_user_id == candidate_user_id,
        )
    )
    if report is None:
        raise AppError(
            code="REPORT_NOT_FOUND",
            message="Examination report not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    if report.report_status != "PUBLISHED":
        raise AppError(
            code="REPORT_NOT_APPEALABLE",
            message=(
                f"Appeals may only be submitted against a PUBLISHED report "
                f"(current status: {report.report_status})."
            ),
            status_code=status.HTTP_409_CONFLICT,
        )

    active_appeal = await db.scalar(
        select(CandidateAppeal).where(
            CandidateAppeal.candidate_user_id == candidate_user_id,
            CandidateAppeal.report_id == report.id,
            CandidateAppeal.status.in_(ACTIVE_APPEAL_STATUSES),
        )
    )
    if active_appeal is not None:
        raise AppError(
            code="ACTIVE_APPEAL_EXISTS",
            message="An active appeal already exists for this published report.",
            status_code=status.HTTP_409_CONFLICT,
        )

    now = datetime.now(UTC)
    cleaned_reason = payload.reason.strip()
    if len(cleaned_reason) < 10:
        raise AppError(
            code="INVALID_APPEAL_REASON",
            message="Appeal explanation must be at least 10 characters.",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        )

    appeal = CandidateAppeal(
        id=uuid4(),
        attempt_id=report.attempt_id,
        candidate_user_id=candidate_user_id,
        report_id=report.id,
        report_version=report.report_version,
        appeal_category=payload.appeal_category,
        reason=cleaned_reason,
        incident_references=[ref.strip() for ref in payload.incident_references if ref.strip()],
        status="SUBMITTED",
        status_history=_append_history(
            None,
            from_status=None,
            to_status="SUBMITTED",
            actor_user_id=candidate_user_id,
            note=f"Submitted appeal ({payload.appeal_category})",
            now=now,
        ),
        idempotency_key=payload.idempotency_key,
        created_at=now,
    )
    db.add(appeal)
    await db.flush()

    db.add(
        AuditEvent(
            actor_user_id=candidate_user_id,
            action="APPEAL_SUBMITTED",
            target_type="candidate_appeal",
            target_id=str(appeal.id),
            request_id=request_id,
            metadata_json={
                "attempt_id": str(report.attempt_id),
                "report_id": str(report.id),
                "report_version": report.report_version,
                "category": payload.appeal_category,
                "new_status": "SUBMITTED",
            },
        )
    )
    await db.commit()

    await _notify_candidate_safe(
        db,
        user_id=candidate_user_id,
        title="Appeal Submitted",
        body=(
            f"Your appeal for report v{report.report_version} has been submitted "
            "for human staff review."
        ),
    )

    assessment = await db.scalar(
        select(Assessment)
        .join(AssessmentAssignment, AssessmentAssignment.assessment_id == Assessment.id)
        .join(ExamAttempt, ExamAttempt.assignment_id == AssessmentAssignment.id)
        .where(ExamAttempt.id == report.attempt_id)
    )
    return _to_candidate_detail(appeal, assessment.title if assessment else "Assessment")


async def list_candidate_appeals_detailed(
    db: AsyncSession,
    *,
    candidate_user_id: UUID,
) -> list[CandidateAppealDetailItem]:
    """List appeals owned by the authenticated candidate with status history."""
    stmt = (
        select(CandidateAppeal, Assessment)
        .join(ExamAttempt, ExamAttempt.id == CandidateAppeal.attempt_id)
        .join(AssessmentAssignment, AssessmentAssignment.id == ExamAttempt.assignment_id)
        .join(Assessment, Assessment.id == AssessmentAssignment.assessment_id)
        .where(CandidateAppeal.candidate_user_id == candidate_user_id)
        .order_by(desc(CandidateAppeal.created_at))
    )
    rows = (await db.execute(stmt)).all()
    return [_to_candidate_detail(appeal, assessment.title) for appeal, assessment in rows]


async def provide_appeal_information(
    db: AsyncSession,
    *,
    appeal_id: UUID,
    candidate_user_id: UUID,
    payload: ProvideAppealInfoRequest,
    request_id: str | None = None,
) -> CandidateAppealDetailItem:
    """Allow candidate to respond when staff requested additional information."""
    appeal = await db.scalar(
        select(CandidateAppeal)
        .where(
            CandidateAppeal.id == appeal_id,
            CandidateAppeal.candidate_user_id == candidate_user_id,
        )
        .with_for_update()
    )
    if appeal is None:
        raise AppError(
            code="APPEAL_NOT_FOUND",
            message="Appeal not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    if appeal.status != "REQUEST_MORE_INFORMATION":
        raise AppError(
            code="APPEAL_INFO_NOT_REQUESTED",
            message="Additional information is not currently requested for this appeal.",
            status_code=status.HTTP_409_CONFLICT,
        )

    cleaned = payload.additional_info.strip()
    if len(cleaned) < 5:
        raise AppError(
            code="INVALID_ADDITIONAL_INFO",
            message="Additional information must be at least 5 characters.",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        )

    now = datetime.now(UTC)
    prev_status = appeal.status
    appeal.candidate_additional_info = cleaned
    appeal.additional_info_provided_at = now
    appeal.status = "UNDER_REVIEW"
    appeal.status_history = _append_history(
        appeal.status_history,
        from_status=prev_status,
        to_status="UNDER_REVIEW",
        actor_user_id=candidate_user_id,
        note="Candidate provided requested information",
        now=now,
    )

    db.add(
        AuditEvent(
            actor_user_id=candidate_user_id,
            action="APPEAL_INFORMATION_PROVIDED",
            target_type="candidate_appeal",
            target_id=str(appeal.id),
            request_id=request_id,
            metadata_json={
                "attempt_id": str(appeal.attempt_id),
                "previous_status": prev_status,
                "new_status": "UNDER_REVIEW",
            },
        )
    )
    await db.commit()

    assessment = await db.scalar(
        select(Assessment)
        .join(AssessmentAssignment, AssessmentAssignment.assessment_id == Assessment.id)
        .join(ExamAttempt, ExamAttempt.assignment_id == AssessmentAssignment.id)
        .where(ExamAttempt.id == appeal.attempt_id)
    )
    return _to_candidate_detail(appeal, assessment.title if assessment else "Assessment")


async def list_staff_appeals(
    db: AsyncSession,
    *,
    status_filter: str = "ALL",
    date_from: date | None = None,
    date_to: date | None = None,
    search: str | None = None,
    page: int = 1,
    page_size: int = 20,
) -> StaffAppealsListResponse:
    """Paginated Staff Appeal Management queue with real SQL metrics."""
    total_appeals = await db.scalar(select(func.count(CandidateAppeal.id))) or 0
    newly_submitted = (
        await db.scalar(
            select(func.count(CandidateAppeal.id)).where(
                CandidateAppeal.status.in_(("SUBMITTED", "OPEN"))
            )
        )
        or 0
    )
    under_review = (
        await db.scalar(
            select(func.count(CandidateAppeal.id)).where(CandidateAppeal.status == "UNDER_REVIEW")
        )
        or 0
    )
    awaiting_info = (
        await db.scalar(
            select(func.count(CandidateAppeal.id)).where(
                CandidateAppeal.status == "REQUEST_MORE_INFORMATION"
            )
        )
        or 0
    )
    resolved = (
        await db.scalar(
            select(func.count(CandidateAppeal.id)).where(
                CandidateAppeal.status.in_(FINAL_APPEAL_STATUSES)
            )
        )
        or 0
    )
    overturned = (
        await db.scalar(
            select(func.count(CandidateAppeal.id)).where(CandidateAppeal.decision == "OVERTURNED")
        )
        or 0
    )

    stmt = (
        select(CandidateAppeal, User, StudentProfile, Assessment)
        .join(User, User.id == CandidateAppeal.candidate_user_id)
        .outerjoin(StudentProfile, StudentProfile.user_id == User.id)
        .join(ExamAttempt, ExamAttempt.id == CandidateAppeal.attempt_id)
        .join(AssessmentAssignment, AssessmentAssignment.id == ExamAttempt.assignment_id)
        .join(Assessment, Assessment.id == AssessmentAssignment.assessment_id)
    )

    if status_filter != "ALL":
        stmt = stmt.where(CandidateAppeal.status == status_filter)
    if date_from is not None:
        stmt = stmt.where(
            CandidateAppeal.created_at >= datetime.combine(date_from, time.min, tzinfo=UTC)
        )
    if date_to is not None:
        stmt = stmt.where(
            CandidateAppeal.created_at <= datetime.combine(date_to, time.max, tzinfo=UTC)
        )
    if search and search.strip():
        pat = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                User.email_normalized.ilike(pat),
                StudentProfile.full_name.ilike(pat),
                Assessment.title.ilike(pat),
            )
        )

    count_stmt = select(func.count()).select_from(stmt.subquery())
    total_filtered = await db.scalar(count_stmt) or 0

    offset = (page - 1) * page_size
    rows = (
        await db.execute(
            stmt.order_by(desc(CandidateAppeal.created_at)).offset(offset).limit(page_size)
        )
    ).all()

    items = [
        StaffAppealQueueItem(
            appeal_id=ap.id,
            attempt_id=ap.attempt_id,
            report_id=ap.report_id,
            report_version=ap.report_version,
            candidate_user_id=ap.candidate_user_id,
            candidate_name=prof.full_name if prof else None,
            candidate_email=user.email_normalized,
            assessment_title=assessment.title,
            appeal_category=ap.appeal_category,
            status=ap.status,
            decision=ap.decision,
            assigned_reviewer_id=ap.assigned_reviewer_id,
            submitted_at=ap.created_at,
            resolved_at=ap.resolved_at,
        )
        for ap, user, prof, assessment in rows
    ]

    return StaffAppealsListResponse(
        summary=StaffAppealsSummary(
            total_appeals=total_appeals,
            newly_submitted=newly_submitted,
            under_review=under_review,
            awaiting_info=awaiting_info,
            resolved=resolved,
            overturned=overturned,
        ),
        total=total_filtered,
        page=page,
        page_size=page_size,
        items=items,
    )


async def get_staff_appeal_dossier(
    db: AsyncSession,
    *,
    appeal_id: UUID,
) -> StaffAppealDossierResponse:
    """Return full Appeal Examination Dossier with original evidence and review history."""
    appeal = await db.scalar(select(CandidateAppeal).where(CandidateAppeal.id == appeal_id))
    if appeal is None:
        raise AppError(
            code="APPEAL_NOT_FOUND",
            message="Appeal not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    attempt = await db.scalar(select(ExamAttempt).where(ExamAttempt.id == appeal.attempt_id))
    user = await db.scalar(select(User).where(User.id == appeal.candidate_user_id))
    profile = await db.scalar(
        select(StudentProfile).where(StudentProfile.user_id == appeal.candidate_user_id)
    )
    assignment = (
        await db.scalar(
            select(AssessmentAssignment).where(AssessmentAssignment.id == attempt.assignment_id)
        )
        if attempt
        else None
    )
    assessment = (
        await db.scalar(select(Assessment).where(Assessment.id == assignment.assessment_id))
        if assignment
        else None
    )
    subject = (
        await db.scalar(select(Subject).where(Subject.id == assessment.subject_id))
        if assessment
        else None
    )
    report = (
        await db.scalar(
            select(CandidateExaminationReport).where(
                CandidateExaminationReport.id == appeal.report_id
            )
        )
        if appeal.report_id
        else None
    )
    review = await db.scalar(select(ReviewCase).where(ReviewCase.attempt_id == appeal.attempt_id))
    result = await db.scalar(
        select(AttemptResult).where(AttemptResult.attempt_id == appeal.attempt_id)
    )
    events = (
        await db.scalars(
            select(ProctoringEvent)
            .where(ProctoringEvent.attempt_id == appeal.attempt_id)
            .order_by(ProctoringEvent.server_received_at)
        )
    ).all()
    evidences = (
        await db.scalars(
            select(EvidenceObject).where(EvidenceObject.attempt_id == appeal.attempt_id)
        )
    ).all()

    return StaffAppealDossierResponse(
        appeal=_to_candidate_detail(appeal, assessment.title if assessment else "Assessment"),
        candidate_name=profile.full_name if profile else None,
        candidate_email=user.email_normalized if user else str(appeal.candidate_user_id),
        assessment_title=assessment.title if assessment else "Assessment",
        subject_name=subject.name if subject else "General",
        attempt_status=attempt.status if attempt else "UNKNOWN",
        published_report_status=report.report_status if report else None,
        published_report_at=report.published_at if report else None,
        published_report_sha256=report.pdf_sha256 if report else None,
        original_review_case_id=review.id if review else None,
        original_review_status=review.status if review else None,
        original_review_decision=review.decision if review else None,
        original_review_reason=review.decision_reason if review else None,
        original_reviewed_at=review.reviewed_at if review else None,
        result_release_status=result.release_status if result else None,
        result_score=result.score if result else None,
        result_max_score=result.max_score if result else None,
        proctoring_events=[
            {
                "id": str(ev.id),
                "event_type": ev.event_type,
                "source": ev.source,
                "confidence": ev.confidence,
                "timestamp": ev.server_received_at.isoformat(),
            }
            for ev in events
        ],
        evidence_items=[
            {
                "evidence_id": str(e.id),
                "event_id": str(e.event_id) if e.event_id else None,
                "evidence_type": e.evidence_type,
                "camera_source": e.camera_source,
                "confidence": e.confidence,
                "storage_status": e.storage_status,
                "review_status": e.review_status,
                "captured_at": e.captured_at.isoformat() if e.captured_at else None,
            }
            for e in evidences
        ],
    )


async def open_appeal_for_review(
    db: AsyncSession,
    *,
    appeal_id: UUID,
    staff_user_id: UUID,
    request_id: str | None = None,
) -> CandidateAppealDetailItem:
    """Transition a SUBMITTED/OPEN appeal to UNDER_REVIEW and assign principal reviewer."""
    appeal = await db.scalar(
        select(CandidateAppeal).where(CandidateAppeal.id == appeal_id).with_for_update()
    )
    if appeal is None:
        raise AppError(
            code="APPEAL_NOT_FOUND",
            message="Appeal not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    if appeal.status in FINAL_APPEAL_STATUSES:
        raise AppError(
            code="APPEAL_ALREADY_RESOLVED",
            message="Resolved appeals cannot be reopened for review.",
            status_code=status.HTTP_409_CONFLICT,
        )

    now = datetime.now(UTC)
    prev_status = appeal.status
    appeal.status = "UNDER_REVIEW"
    appeal.assigned_reviewer_id = staff_user_id
    appeal.status_history = _append_history(
        appeal.status_history,
        from_status=prev_status,
        to_status="UNDER_REVIEW",
        actor_user_id=staff_user_id,
        note="Staff opened appeal for review",
        now=now,
    )

    db.add(
        AuditEvent(
            actor_user_id=staff_user_id,
            action="APPEAL_OPENED_FOR_REVIEW",
            target_type="candidate_appeal",
            target_id=str(appeal.id),
            request_id=request_id,
            metadata_json={
                "attempt_id": str(appeal.attempt_id),
                "previous_status": prev_status,
                "new_status": "UNDER_REVIEW",
            },
        )
    )
    await db.commit()

    assessment = await db.scalar(
        select(Assessment)
        .join(AssessmentAssignment, AssessmentAssignment.assessment_id == Assessment.id)
        .join(ExamAttempt, ExamAttempt.assignment_id == AssessmentAssignment.id)
        .where(ExamAttempt.id == appeal.attempt_id)
    )
    return _to_candidate_detail(appeal, assessment.title if assessment else "Assessment")


async def request_more_information(
    db: AsyncSession,
    *,
    appeal_id: UUID,
    staff_user_id: UUID,
    payload: RequestAppealInfoPayload,
    request_id: str | None = None,
) -> CandidateAppealDetailItem:
    """Request additional candidate information without marking the appeal resolved."""
    appeal = await db.scalar(
        select(CandidateAppeal).where(CandidateAppeal.id == appeal_id).with_for_update()
    )
    if appeal is None:
        raise AppError(
            code="APPEAL_NOT_FOUND",
            message="Appeal not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    if appeal.status in FINAL_APPEAL_STATUSES:
        raise AppError(
            code="APPEAL_ALREADY_RESOLVED",
            message="Resolved appeals cannot request additional information.",
            status_code=status.HTTP_409_CONFLICT,
        )

    prompt = payload.prompt.strip()
    if len(prompt) < 5:
        raise AppError(
            code="INVALID_INFO_REQUEST",
            message="Information request prompt must be at least 5 characters.",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        )

    now = datetime.now(UTC)
    prev_status = appeal.status
    appeal.status = "REQUEST_MORE_INFORMATION"
    appeal.assigned_reviewer_id = staff_user_id
    appeal.info_request_prompt = prompt
    appeal.additional_info_requested_at = now
    appeal.status_history = _append_history(
        appeal.status_history,
        from_status=prev_status,
        to_status="REQUEST_MORE_INFORMATION",
        actor_user_id=staff_user_id,
        note=prompt,
        now=now,
    )

    db.add(
        AuditEvent(
            actor_user_id=staff_user_id,
            action="APPEAL_INFORMATION_REQUESTED",
            target_type="candidate_appeal",
            target_id=str(appeal.id),
            request_id=request_id,
            metadata_json={
                "attempt_id": str(appeal.attempt_id),
                "previous_status": prev_status,
                "new_status": "REQUEST_MORE_INFORMATION",
                "reason": prompt,
            },
        )
    )
    await db.commit()

    await _notify_candidate_safe(
        db,
        user_id=appeal.candidate_user_id,
        title="Additional Information Requested for Appeal",
        body=f"Staff requested clarification on your appeal: {prompt}",
    )

    assessment = await db.scalar(
        select(Assessment)
        .join(AssessmentAssignment, AssessmentAssignment.assessment_id == Assessment.id)
        .join(ExamAttempt, ExamAttempt.assignment_id == AssessmentAssignment.id)
        .where(ExamAttempt.id == appeal.attempt_id)
    )
    return _to_candidate_detail(appeal, assessment.title if assessment else "Assessment")


async def decide_appeal(
    db: AsyncSession,
    *,
    appeal_id: UUID,
    staff_user_id: UUID,
    staff_permissions: frozenset[str],
    payload: DecideAppealPayload,
    request_id: str | None = None,
) -> CandidateAppealDetailItem:
    """Resolve an appeal without silently overwriting ReviewCase or AttemptResult."""
    if not payload.confirm_decision:
        raise AppError(
            code="APPEAL_CONFIRMATION_REQUIRED",
            message="Explicit confirmation is required to record an appeal decision.",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        )

    explanation = payload.decision_explanation.strip()
    if len(explanation) < 10:
        raise AppError(
            code="INVALID_APPEAL_DECISION_REASON",
            message="Appeal decision explanation must be at least 10 characters.",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        )

    appeal = await db.scalar(
        select(CandidateAppeal).where(CandidateAppeal.id == appeal_id).with_for_update()
    )
    if appeal is None:
        raise AppError(
            code="APPEAL_NOT_FOUND",
            message="Appeal not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    if appeal.status in FINAL_APPEAL_STATUSES:
        raise AppError(
            code="APPEAL_ALREADY_RESOLVED",
            message="This appeal has already been resolved.",
            status_code=status.HTTP_409_CONFLICT,
        )

    # Optional explicit underlying ReviewCase reopen (never silent overwrite!)
    if payload.reopen_underlying_review:
        if "proctoring:review" not in staff_permissions:
            raise AppError(
                code="FORBIDDEN",
                message=(
                    "proctoring:review permission is required to reopen an underlying review case."
                ),
                status_code=status.HTTP_403_FORBIDDEN,
            )
        reopen_reason = (payload.reopen_reason or "").strip()
        if len(reopen_reason) < 5:
            raise AppError(
                code="INVALID_REOPEN_REASON",
                message="Reopen reason of at least 5 characters is required.",
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )
        review_case = await db.scalar(
            select(ReviewCase).where(ReviewCase.attempt_id == appeal.attempt_id).with_for_update()
        )
        if review_case is not None and review_case.status == "CLOSED":
            from app.modules.reviews import service as review_service

            await review_service.reopen_review_case(
                db,
                case=review_case,
                staff_user_id=staff_user_id,
                reason=reopen_reason,
                request_id=request_id,
            )
            db.add(
                AuditEvent(
                    actor_user_id=staff_user_id,
                    action="UNDERLYING_REVIEW_REOPENED",
                    target_type="review_case",
                    target_id=str(review_case.id),
                    request_id=request_id,
                    metadata_json={
                        "appeal_id": str(appeal.id),
                        "attempt_id": str(appeal.attempt_id),
                        "reason": reopen_reason,
                    },
                )
            )

    now = datetime.now(UTC)
    prev_status = appeal.status
    appeal.status = "RESOLVED"
    appeal.decision = payload.decision
    appeal.decision_explanation = explanation
    appeal.supporting_reasoning = (
        payload.supporting_reasoning.strip() if payload.supporting_reasoning else None
    )
    appeal.resolution = explanation
    appeal.assigned_reviewer_id = appeal.assigned_reviewer_id or staff_user_id
    appeal.resolved_by = staff_user_id
    appeal.resolved_at = now
    appeal.status_history = _append_history(
        appeal.status_history,
        from_status=prev_status,
        to_status="RESOLVED",
        actor_user_id=staff_user_id,
        note=f"Decision {payload.decision}: {explanation}",
        now=now,
    )

    db.add(
        AuditEvent(
            actor_user_id=staff_user_id,
            action="APPEAL_DECIDED",
            target_type="candidate_appeal",
            target_id=str(appeal.id),
            request_id=request_id,
            metadata_json={
                "attempt_id": str(appeal.attempt_id),
                "report_id": str(appeal.report_id) if appeal.report_id else None,
                "previous_status": prev_status,
                "new_status": "RESOLVED",
                "decision": payload.decision,
                "reason": explanation,
            },
        )
    )
    await db.commit()

    # Optional revised draft report generation (only if explicitly requested & permitted)
    if payload.generate_revised_report:
        if "exam:reports:publish" not in staff_permissions:
            raise AppError(
                code="FORBIDDEN",
                message="exam:reports:publish permission is required to generate a revised report.",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        from app.modules.reports import service as report_service

        prev_report = (
            await db.scalar(
                select(CandidateExaminationReport).where(
                    CandidateExaminationReport.id == appeal.report_id
                )
            )
            if appeal.report_id
            else None
        )
        selected_ids = (
            [UUID(eid) for eid in (prev_report.selected_evidence_ids or [])] if prev_report else []
        )
        draft_item = await report_service.generate_draft_report(
            db,
            attempt_id=appeal.attempt_id,
            staff_user_id=staff_user_id,
            selected_evidence_ids=selected_ids,
            staff_explanation=f"Appeal Resolution ({payload.decision}): {explanation}",
            request_id=request_id,
        )
        db.add(
            AuditEvent(
                actor_user_id=staff_user_id,
                action="APPEAL_REPORT_VERSION_GENERATED",
                target_type="candidate_examination_report",
                target_id=str(draft_item.id),
                request_id=request_id,
                metadata_json={
                    "appeal_id": str(appeal.id),
                    "attempt_id": str(appeal.attempt_id),
                    "version": draft_item.report_version,
                },
            )
        )
        await db.commit()

    await _notify_candidate_safe(
        db,
        user_id=appeal.candidate_user_id,
        title="Appeal Decision Recorded",
        body=f"Your appeal has been resolved ({payload.decision}).",
    )

    assessment = await db.scalar(
        select(Assessment)
        .join(AssessmentAssignment, AssessmentAssignment.assessment_id == Assessment.id)
        .join(ExamAttempt, ExamAttempt.assignment_id == AssessmentAssignment.id)
        .where(ExamAttempt.id == appeal.attempt_id)
    )
    return _to_candidate_detail(appeal, assessment.title if assessment else "Assessment")
