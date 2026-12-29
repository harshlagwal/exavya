"""Staff Examination Management dashboard and Candidate Dossier query/review services."""

from datetime import UTC, date, datetime, time
from math import ceil
from typing import Literal
from uuid import UUID

from app.core.errors import AppError
from app.models import (
    Assessment,
    AssessmentAssignment,
    AttemptAnswer,
    AttemptQuestion,
    AttemptResult,
    AttemptWarning,
    AuditEvent,
    CandidateAppeal,
    EvidenceObject,
    ExamAttempt,
    Institution,
    ProctoringEvent,
    ProctoringSession,
    QuestionAnswerKey,
    QuestionOption,
    QuestionVersion,
    ReviewCase,
    StudentProfile,
    Subject,
    User,
)
from app.modules.staff_operations.schemas import (
    CandidateDossierResponse,
    DossierAppealItem,
    DossierCandidateOverview,
    DossierDeviceSession,
    DossierEvidenceItem,
    DossierResultsSection,
    DossierReviewDecisionRequest,
    DossierReviewDecisionResponse,
    DossierReviewHistoryItem,
    DossierReviewSection,
    DossierTimelineItem,
    ExaminationAttemptRow,
    ExaminationAttemptsResponse,
    ExaminationSummaryMetrics,
    StaffPaperOption,
    StaffPaperQuestionItem,
)
from fastapi import status
from sqlalchemy import ColumnElement, asc, case, desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession


async def list_examination_attempts(
    db: AsyncSession,
    *,
    filter_status: str = "ALL",
    search: str | None = None,
    assessment_id: UUID | None = None,
    institution_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    sort_by: str = "started_at",
    sort_dir: str = "desc",
    page: int = 1,
    page_size: int = 20,
) -> ExaminationAttemptsResponse:
    """Return paginated examination attempts and real SQL summary metrics."""
    # Real summary counts across all attempts & review cases
    total_attempts = int(
        await db.scalar(select(func.count(ExamAttempt.id))) or 0
    )
    completed_attempts = int(
        await db.scalar(
            select(func.count(ExamAttempt.id)).where(
                ExamAttempt.status.in_(
                    ["SUBMITTED", "TIMED_OUT", "AUTO_SUBMITTED", "GRADED", "FINAL"]
                )
            )
        )
        or 0
    )
    pending_review = int(
        await db.scalar(select(func.count(ReviewCase.id)).where(ReviewCase.status == "OPEN"))
        or 0
    )
    under_review = int(
        await db.scalar(
            select(func.count(ExamAttempt.id)).where(ExamAttempt.status == "UNDER_REVIEW")
        )
        or 0
    )
    additional_info_requested = int(
        await db.scalar(select(func.count(ReviewCase.id)).where(ReviewCase.status == "IN_REVIEW"))
        or 0
    )
    reviewed_cases = int(
        await db.scalar(select(func.count(ReviewCase.id)).where(ReviewCase.status == "CLOSED"))
        or 0
    )

    ev_agg = (
        select(
            EvidenceObject.attempt_id.label("aid"),
            func.count(EvidenceObject.id).label("ev_total"),
            func.sum(case((EvidenceObject.storage_status == "AVAILABLE", 1), else_=0)).label(
                "ev_avail"
            ),
            func.sum(case((EvidenceObject.storage_status == "FAILED", 1), else_=0)).label(
                "ev_failed"
            ),
        )
        .group_by(EvidenceObject.attempt_id)
        .subquery()
    )

    base_stmt = (
        select(
            ExamAttempt,
            User,
            StudentProfile,
            Institution,
            Assessment,
            Subject,
            AttemptResult,
            ReviewCase,
            func.coalesce(ev_agg.c.ev_total, 0).label("ev_total"),
            func.coalesce(ev_agg.c.ev_avail, 0).label("ev_avail"),
            func.coalesce(ev_agg.c.ev_failed, 0).label("ev_failed"),
        )
        .join(User, User.id == ExamAttempt.candidate_user_id)
        .outerjoin(StudentProfile, StudentProfile.user_id == User.id)
        .outerjoin(Institution, Institution.id == StudentProfile.institution_id)
        .join(AssessmentAssignment, AssessmentAssignment.id == ExamAttempt.assignment_id)
        .join(Assessment, Assessment.id == AssessmentAssignment.assessment_id)
        .join(Subject, Subject.id == Assessment.subject_id)
        .outerjoin(AttemptResult, AttemptResult.attempt_id == ExamAttempt.id)
        .outerjoin(ReviewCase, ReviewCase.attempt_id == ExamAttempt.id)
        .outerjoin(ev_agg, ev_agg.c.aid == ExamAttempt.id)
    )

    conditions: list[ColumnElement[bool]] = []
    if filter_status == "COMPLETED":
        conditions.append(
            ExamAttempt.status.in_(["SUBMITTED", "TIMED_OUT", "AUTO_SUBMITTED", "GRADED", "FINAL"])
        )
    elif filter_status == "PENDING_REVIEW":
        conditions.append(ReviewCase.status == "OPEN")
    elif filter_status == "UNDER_REVIEW":
        conditions.append(
            or_(ExamAttempt.status == "UNDER_REVIEW", ReviewCase.status == "IN_REVIEW")
        )
    elif filter_status == "REVIEWED":
        conditions.append(ReviewCase.status == "CLOSED")
    elif filter_status == "REPEATED_ALERTS":
        conditions.append(ExamAttempt.warning_count >= 2)
    elif filter_status == "EVIDENCE_AVAILABLE":
        conditions.append(func.coalesce(ev_agg.c.ev_avail, 0) > 0)
    elif filter_status == "EVIDENCE_UNAVAILABLE":
        conditions.append(func.coalesce(ev_agg.c.ev_failed, 0) > 0)

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        conditions.append(
            or_(
                User.email_normalized.ilike(pattern),
                StudentProfile.full_name.ilike(pattern),
                Assessment.title.ilike(pattern),
            )
        )
    if assessment_id is not None:
        conditions.append(Assessment.id == assessment_id)
    if institution_id is not None:
        conditions.append(Institution.id == institution_id)
    if date_from is not None:
        conditions.append(
            ExamAttempt.started_at >= datetime.combine(date_from, time.min, tzinfo=UTC)
        )
    if date_to is not None:
        conditions.append(
            ExamAttempt.started_at <= datetime.combine(date_to, time.max, tzinfo=UTC)
        )

    if conditions:
        base_stmt = base_stmt.where(*conditions)

    count_stmt = select(func.count()).select_from(base_stmt.subquery())
    total = int(await db.scalar(count_stmt) or 0)

    sort_col = (
        ExamAttempt.warning_count
        if sort_by == "warning_count"
        else AttemptResult.score
        if sort_by == "score"
        else ExamAttempt.started_at
    )
    order_expr = asc(sort_col) if sort_dir == "asc" else desc(sort_col)

    paged_stmt = base_stmt.order_by(order_expr).offset((page - 1) * page_size).limit(page_size)
    rows = (await db.execute(paged_stmt)).all()

    items: list[ExaminationAttemptRow] = []
    for (
        attempt,
        user,
        profile,
        inst,
        assessment,
        subject,
        result,
        review,
        ev_total,
        ev_avail,
        ev_failed,
    ) in rows:
        duration_sec = (
            int((attempt.submitted_at - attempt.started_at).total_seconds())
            if attempt.submitted_at is not None
            else None
        )
        items.append(
            ExaminationAttemptRow(
                attempt_id=attempt.id,
                candidate_user_id=user.id,
                candidate_name=profile.full_name if profile else None,
                candidate_email=user.email_normalized,
                institution_id=inst.id if inst else None,
                institution_name=inst.canonical_name if inst else None,
                programme=profile.programme if profile else None,
                assessment_id=assessment.id,
                assessment_title=assessment.title,
                subject_name=subject.name,
                started_at=attempt.started_at,
                submitted_at=attempt.submitted_at,
                duration_seconds=duration_sec,
                status=attempt.status,
                score=float(result.score) if result else None,
                max_score=float(result.max_score) if result else None,
                warning_count=attempt.warning_count,
                evidence_count=int(ev_total or 0),
                evidence_available_count=int(ev_avail or 0),
                evidence_failed_count=int(ev_failed or 0),
                review_case_id=review.id if review else None,
                review_status=review.status if review else None,
                review_decision=review.decision if review else None,
            )
        )

    total_pages = max(1, ceil(total / page_size)) if total > 0 else 1
    return ExaminationAttemptsResponse(
        summary=ExaminationSummaryMetrics(
            total_attempts=total_attempts,
            completed_attempts=completed_attempts,
            pending_review=pending_review,
            under_review=under_review,
            additional_info_requested=additional_info_requested,
            reviewed_cases=reviewed_cases,
        ),
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


async def get_candidate_dossier(
    db: AsyncSession,
    *,
    attempt_id: UUID,
    staff_user_id: UUID,
    request_id: str | None = None,
) -> CandidateDossierResponse:
    """Build complete Candidate Examination Dossier for authorized staff."""
    row = (
        await db.execute(
            select(
                ExamAttempt,
                User,
                StudentProfile,
                Institution,
                Assessment,
                Subject,
                AttemptResult,
                ReviewCase,
                ProctoringSession,
            )
            .join(User, User.id == ExamAttempt.candidate_user_id)
            .outerjoin(StudentProfile, StudentProfile.user_id == User.id)
            .outerjoin(Institution, Institution.id == StudentProfile.institution_id)
            .join(AssessmentAssignment, AssessmentAssignment.id == ExamAttempt.assignment_id)
            .join(Assessment, Assessment.id == AssessmentAssignment.assessment_id)
            .join(Subject, Subject.id == Assessment.subject_id)
            .outerjoin(AttemptResult, AttemptResult.attempt_id == ExamAttempt.id)
            .outerjoin(ReviewCase, ReviewCase.attempt_id == ExamAttempt.id)
            .outerjoin(ProctoringSession, ProctoringSession.attempt_id == ExamAttempt.id)
            .where(ExamAttempt.id == attempt_id)
        )
    ).first()
    if row is None:
        raise AppError(
            code="ATTEMPT_NOT_FOUND",
            message="Exam attempt not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    attempt, user, profile, inst, assessment, subject, result, review, proc_session = row
    duration_sec = (
        int((attempt.submitted_at - attempt.started_at).total_seconds())
        if attempt.submitted_at is not None
        else None
    )

    # Question-wise responses
    q_rows = (
        await db.execute(
            select(AttemptQuestion, QuestionVersion, AttemptAnswer, QuestionAnswerKey)
            .join(QuestionVersion, QuestionVersion.id == AttemptQuestion.question_version_id)
            .outerjoin(
                AttemptAnswer,
                (AttemptAnswer.attempt_id == attempt.id)
                & (AttemptAnswer.attempt_question_id == AttemptQuestion.id),
            )
            .outerjoin(
                QuestionAnswerKey,
                QuestionAnswerKey.question_version_id == QuestionVersion.id,
            )
            .where(AttemptQuestion.attempt_id == attempt.id)
            .order_by(AttemptQuestion.position)
        )
    ).all()

    qv_ids = [qv.id for _, qv, _, _ in q_rows]
    options_by_qv: dict[UUID, list[StaffPaperOption]] = {}
    if qv_ids:
        opt_rows = (
            await db.scalars(
                select(QuestionOption)
                .where(QuestionOption.question_version_id.in_(qv_ids))
                .order_by(QuestionOption.display_order)
            )
        ).all()
        for opt in opt_rows:
            options_by_qv.setdefault(opt.question_version_id, []).append(
                StaffPaperOption(
                    option_id=opt.id,
                    option_key=opt.option_key,
                    text=str(opt.content_json.get("text", "")),
                )
            )

    questions: list[StaffPaperQuestionItem] = []
    for aq, qv, ans, key in q_rows:
        selected_id = ans.selected_option_id if ans else None
        correct_id = key.correct_option_id if key else None
        is_correct = (
            (selected_id == correct_id)
            if (selected_id is not None and correct_id is not None)
            else None
        )
        questions.append(
            StaffPaperQuestionItem(
                position=aq.position,
                stem=str(qv.stem_json.get("text", "")),
                marks=float(aq.marks_snapshot),
                selected_option_id=selected_id,
                correct_option_id=correct_id,
                is_correct=is_correct,
                options=options_by_qv.get(qv.id, []),
            )
        )

    events = list(
        (
            await db.scalars(
                select(ProctoringEvent)
                .where(ProctoringEvent.attempt_id == attempt.id)
                .order_by(ProctoringEvent.server_received_at)
            )
        ).all()
    )
    warnings = list(
        (
            await db.scalars(
                select(AttemptWarning)
                .where(AttemptWarning.attempt_id == attempt.id)
                .order_by(AttemptWarning.warning_number)
            )
        ).all()
    )
    warnings_by_event = {w.source_event_id: w for w in warnings}

    evidences = list(
        (
            await db.scalars(
                select(EvidenceObject)
                .where(EvidenceObject.attempt_id == attempt.id)
                .order_by(EvidenceObject.received_at)
            )
        ).all()
    )
    evidence_by_event = {ev.event_id: ev for ev in evidences if ev.event_id is not None}

    timeline: list[DossierTimelineItem] = []
    cam_disconnects = 0
    fs_exits = 0
    vis_hidden = 0

    for evt in events:
        if evt.event_type == "CAMERA_TRACK_ENDED":
            cam_disconnects += 1
        elif evt.event_type == "FULLSCREEN_EXIT":
            fs_exits += 1
        elif evt.event_type == "VISIBILITY_HIDDEN":
            vis_hidden += 1

        linked_warn = warnings_by_event.get(evt.id)
        linked_ev = evidence_by_event.get(evt.id)
        category: Literal[
            "CV_DETECTION",
            "BROWSER_TELEMETRY",
            "CAMERA_CONNECTIVITY",
            "WARNING_ISSUED",
            "HUMAN_REVIEW",
        ] = (
            "CAMERA_CONNECTIVITY"
            if evt.event_type in {"CAMERA_TRACK_ENDED", "CAMERA_PERMISSION_DENIED"}
            else "CV_DETECTION"
            if evt.source == "CV_MODEL"
            else "BROWSER_TELEMETRY"
        )
        cam_src = (
            linked_ev.camera_source
            if linked_ev is not None
            else str(evt.metadata_json.get("camera_source", "")) or None
        )
        timeline.append(
            DossierTimelineItem(
                id=f"evt-{evt.id}",
                category=category,
                event_type=evt.event_type,
                source=evt.source,
                timestamp=evt.server_received_at,
                confidence=evt.confidence,
                camera_source=cam_src,
                warning_number=linked_warn.warning_number if linked_warn else None,
                evidence_status=linked_ev.storage_status if linked_ev else None,
                detail=(
                    f"Warning {linked_warn.warning_number} issued"
                    if linked_warn
                    else "Telemetry recorded"
                ),
            )
        )

    review_history: list[DossierReviewHistoryItem] = []
    if review is not None:
        audits = list(
            (
                await db.scalars(
                    select(AuditEvent)
                    .where(
                        AuditEvent.target_type == "review_case",
                        AuditEvent.target_id == str(review.id),
                    )
                    .order_by(AuditEvent.occurred_at)
                )
            ).all()
        )
        for a in audits:
            meta = a.metadata_json or {}
            decision_val = str(meta.get("decision")) if meta.get("decision") else None
            reason_val = str(meta.get("reason")) if meta.get("reason") else None
            review_history.append(
                DossierReviewHistoryItem(
                    audit_id=a.id,
                    action=a.action,
                    actor_user_id=a.actor_user_id,
                    timestamp=a.occurred_at,
                    decision=decision_val,
                    reason=reason_val,
                )
            )
            timeline.append(
                DossierTimelineItem(
                    id=f"audit-{a.id}",
                    category="HUMAN_REVIEW",
                    event_type=a.action,
                    source="STAFF_REVIEW",
                    timestamp=a.occurred_at,
                    detail=decision_val or a.action,
                )
            )

    timeline.sort(key=lambda item: item.timestamp)

    appeals = list(
        (
            await db.scalars(
                select(CandidateAppeal)
                .where(CandidateAppeal.attempt_id == attempt.id)
                .order_by(desc(CandidateAppeal.created_at))
            )
        ).all()
    )

    evidence_gallery = [
        DossierEvidenceItem(
            evidence_id=ev.id,
            event_id=ev.event_id,
            evidence_type=ev.evidence_type,
            confidence=ev.confidence,
            camera_source=ev.camera_source,
            captured_at=ev.captured_at,
            received_at=ev.received_at,
            width=ev.width,
            height=ev.height,
            size_bytes=ev.size_bytes,
            storage_status=ev.storage_status,
            review_status=ev.review_status,
            reviewer_id=ev.reviewer_id,
            reviewed_at=ev.reviewed_at,
            incident_number=(
                warnings_by_event[ev.event_id].warning_number
                if ev.event_id and ev.event_id in warnings_by_event
                else None
            ),
        )
        for ev in evidences
    ]

    db.add(
        AuditEvent(
            actor_user_id=staff_user_id,
            action="STAFF_DOSSIER_VIEWED",
            target_type="exam_attempt",
            target_id=str(attempt.id),
            request_id=request_id,
        )
    )
    await db.commit()

    return CandidateDossierResponse(
        overview=DossierCandidateOverview(
            attempt_id=attempt.id,
            candidate_user_id=user.id,
            candidate_name=profile.full_name if profile else None,
            candidate_email=user.email_normalized,
            institution_name=inst.canonical_name if inst else None,
            programme=profile.programme if profile else None,
            assessment_id=assessment.id,
            assessment_title=assessment.title,
            subject_name=subject.name,
            started_at=attempt.started_at,
            submitted_at=attempt.submitted_at,
            duration_seconds=duration_sec,
            status=attempt.status,
            submission_reason=attempt.submission_reason,
            warning_count=attempt.warning_count,
            review_status=review.status if review else None,
        ),
        results=DossierResultsSection(
            score=float(result.score) if result else None,
            max_score=float(result.max_score) if result else None,
            correct_count=result.correct_count if result else None,
            incorrect_count=result.incorrect_count if result else None,
            unanswered_count=result.unanswered_count if result else None,
            release_status=result.release_status if result else None,
            questions=questions,
        ),
        timeline=timeline,
        evidence_gallery=evidence_gallery,
        device_session=DossierDeviceSession(
            camera_state=proc_session.camera_state if proc_session else None,
            microphone_state=proc_session.microphone_state if proc_session else None,
            browser_mode=proc_session.browser_mode if proc_session else None,
            camera_disconnect_count=cam_disconnects,
            fullscreen_exit_count=fs_exits,
            visibility_hidden_count=vis_hidden,
        ),
        review_and_appeals=DossierReviewSection(
            case_id=review.id if review else None,
            priority=review.priority if review else None,
            status=review.status if review else None,
            assigned_reviewer_id=review.assigned_reviewer_id if review else None,
            decision=review.decision if review else None,
            decision_reason=review.decision_reason if review else None,
            reviewed_at=review.reviewed_at if review else None,
            created_at=review.created_at if review else None,
            history=review_history,
            appeals=[
                DossierAppealItem(
                    id=ap.id,
                    reason=ap.reason,
                    status=ap.status,
                    resolution=ap.resolution,
                    created_at=ap.created_at,
                )
                for ap in appeals
            ],
        ),
    )


async def decide_attempt_dossier_review(
    db: AsyncSession,
    *,
    attempt_id: UUID,
    staff_user_id: UUID,
    payload: DossierReviewDecisionRequest,
    request_id: str | None = None,
) -> DossierReviewDecisionResponse:
    """Record a staff review decision for an attempt dossier (preserving events & evidence)."""
    attempt = await db.scalar(
        select(ExamAttempt).where(ExamAttempt.id == attempt_id).with_for_update()
    )
    if attempt is None:
        raise AppError(
            code="ATTEMPT_NOT_FOUND",
            message="Exam attempt not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    reason = payload.decision_reason.strip()
    if len(reason) < 5:
        raise AppError(
            code="INVALID_REVIEW_REASON",
            message="Reviewer explanation must be at least 5 characters.",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        )

    from app.modules.reviews import service as review_service

    review = await db.scalar(
        select(ReviewCase).where(ReviewCase.attempt_id == attempt.id).with_for_update()
    )
    if review is None:
        review = ReviewCase(attempt_id=attempt.id, status="OPEN", priority="MEDIUM")
        db.add(review)
        await db.flush()

    review, updated_attempt, reviewed_at = await review_service.decide_review_case(
        db,
        case=review,
        staff_user_id=staff_user_id,
        action=payload.action,
        decision=None,
        decision_reason=payload.decision_reason,
        evidence_id=payload.evidence_id,
        attempt=attempt,
        request_id=request_id,
    )
    return DossierReviewDecisionResponse(
        case_id=review.id,
        attempt_id=attempt.id,
        review_status=review.status,
        decision=review.decision,
        decision_reason=review.decision_reason or payload.decision_reason.strip(),
        attempt_status=(updated_attempt or attempt).status,
        reviewed_at=reviewed_at,
    )
