"""Staff operations endpoints for viewing registered candidates, student papers, and publishing results."""

from datetime import UTC, date, datetime, timedelta
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import desc, func, select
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
from app.models import (
    Assessment,
    AssessmentAssignment,
    AttemptAnswer,
    AttemptQuestion,
    AttemptResult,
    AuditEvent,
    CandidateNotification,
    ExamAttempt,
    Institution,
    ProctoringEvent,
    Question,
    QuestionAnswerKey,
    QuestionOption,
    QuestionVersion,
    ReviewCase,
    Role,
    StudentProfile,
    Subject,
    User,
    UserRole,
)
from app.modules.staff_operations import dossier as dossier_service
from app.modules.staff_operations.schemas import (
    AssignAllRequest,
    AssignAllResponse,
    CandidateDossierResponse,
    DossierReviewDecisionRequest,
    DossierReviewDecisionResponse,
    ExaminationAttemptsResponse,
    PublishResultRequest,
    PublishResultResponse,
    StaffAttemptItem,
    StaffAttemptPaperResponse,
    StaffBankQuestionItem,
    StaffBroadcastNotificationRequest,
    StaffBroadcastNotificationResponse,
    StaffCandidateItem,
    StaffPaperOption,
    StaffPaperQuestionItem,
    StaffProctoringEventItem,
)

router = APIRouter(prefix="/staff", tags=["staff-operations"])
require_proctoring_review = require_permissions("proctoring:review")
require_exam_reports_read = require_permissions("exam:reports:read")


def _require_staff_ops(principal: AuthenticatedPrincipal) -> None:
    allowed = {"exam:manage", "proctoring:review", "role:assign"}
    if not (principal.permissions & allowed):
        raise AppError(
            code="FORBIDDEN",
            message="Staff permissions are required for this resource.",
            status_code=status.HTTP_403_FORBIDDEN,
        )


@router.get("/candidates", response_model=list[StaffCandidateItem])
async def list_registered_candidates(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> list[StaffCandidateItem]:
    """Return all registered candidates with institution and attempt count from PostgreSQL."""
    _require_staff_ops(principal)

    attempt_counts_sq = (
        select(
            ExamAttempt.candidate_user_id.label("uid"),
            func.count(ExamAttempt.id).label("cnt"),
        )
        .group_by(ExamAttempt.candidate_user_id)
        .subquery()
    )

    stmt = (
        select(
            User,
            StudentProfile,
            Institution,
            func.coalesce(attempt_counts_sq.c.cnt, 0).label("attempts_count"),
        )
        .join(UserRole, UserRole.user_id == User.id)
        .join(Role, Role.id == UserRole.role_id)
        .outerjoin(StudentProfile, StudentProfile.user_id == User.id)
        .outerjoin(Institution, Institution.id == StudentProfile.institution_id)
        .outerjoin(attempt_counts_sq, attempt_counts_sq.c.uid == User.id)
        .where(Role.code == "CANDIDATE")
        .order_by(desc(User.created_at))
        .limit(200)
    )
    rows = (await db.execute(stmt)).all()
    return [
        StaffCandidateItem(
            user_id=user.id,
            email=user.email_normalized,
            full_name=profile.full_name if profile else None,
            institution_name=inst.canonical_name if inst else None,
            programme=profile.programme if profile else None,
            account_status=user.account_status,
            email_verified=user.email_verified_at is not None,
            attempts_count=int(cnt or 0),
            created_at=user.created_at,
        )
        for user, profile, inst, cnt in rows
    ]


@router.get("/attempts", response_model=list[StaffAttemptItem])
async def list_staff_attempts(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> list[StaffAttemptItem]:
    """Return all candidate exam attempts, scores, release status, and review status."""
    _require_staff_ops(principal)

    stmt = (
        select(
            ExamAttempt,
            User,
            StudentProfile,
            Assessment,
            Subject,
            AttemptResult,
            ReviewCase,
        )
        .join(User, User.id == ExamAttempt.candidate_user_id)
        .outerjoin(StudentProfile, StudentProfile.user_id == User.id)
        .join(AssessmentAssignment, AssessmentAssignment.id == ExamAttempt.assignment_id)
        .join(Assessment, Assessment.id == AssessmentAssignment.assessment_id)
        .join(Subject, Subject.id == Assessment.subject_id)
        .outerjoin(AttemptResult, AttemptResult.attempt_id == ExamAttempt.id)
        .outerjoin(ReviewCase, ReviewCase.attempt_id == ExamAttempt.id)
        .order_by(desc(ExamAttempt.started_at))
        .limit(200)
    )
    rows = (await db.execute(stmt)).all()
    return [
        StaffAttemptItem(
            attempt_id=attempt.id,
            candidate_user_id=user.id,
            candidate_name=profile.full_name if profile else None,
            candidate_email=user.email_normalized,
            assessment_title=assessment.title,
            subject_name=subject.name,
            status=attempt.status,
            started_at=attempt.started_at,
            submitted_at=attempt.submitted_at,
            warning_count=attempt.warning_count,
            score=result.score if result else None,
            max_score=result.max_score if result else None,
            correct_count=result.correct_count if result else None,
            incorrect_count=result.incorrect_count if result else None,
            unanswered_count=result.unanswered_count if result else None,
            release_status=result.release_status if result else None,
            review_status=review.status if review else None,
        )
        for attempt, user, profile, assessment, subject, result, review in rows
    ]


@router.get("/attempts/{attempt_id}/paper", response_model=StaffAttemptPaperResponse)
async def get_staff_attempt_paper(
    attempt_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> StaffAttemptPaperResponse:
    """Return full question-by-question paper, student selections, and answer keys for staff review."""
    _require_staff_ops(principal)

    row = (
        await db.execute(
            select(ExamAttempt, User, StudentProfile, Assessment, AttemptResult)
            .join(User, User.id == ExamAttempt.candidate_user_id)
            .outerjoin(StudentProfile, StudentProfile.user_id == User.id)
            .join(AssessmentAssignment, AssessmentAssignment.id == ExamAttempt.assignment_id)
            .join(Assessment, Assessment.id == AssessmentAssignment.assessment_id)
            .outerjoin(AttemptResult, AttemptResult.attempt_id == ExamAttempt.id)
            .where(ExamAttempt.id == attempt_id)
        )
    ).first()
    if row is None:
        raise AppError(
            code="ATTEMPT_NOT_FOUND",
            message="Exam attempt not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    attempt, user, profile, assessment, result = row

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

    event_rows = (
        await db.scalars(
            select(ProctoringEvent)
            .where(ProctoringEvent.attempt_id == attempt.id)
            .order_by(desc(ProctoringEvent.server_received_at))
            .limit(100)
        )
    ).all()

    return StaffAttemptPaperResponse(
        attempt_id=attempt.id,
        candidate_name=profile.full_name if profile else None,
        candidate_email=user.email_normalized,
        assessment_title=assessment.title,
        status=attempt.status,
        warning_count=attempt.warning_count,
        submission_reason=attempt.submission_reason,
        score=result.score if result else None,
        max_score=result.max_score if result else None,
        release_status=result.release_status if result else None,
        proctoring_events=[
            StaffProctoringEventItem(
                event_type=ev.event_type,
                source=ev.source,
                confidence=ev.confidence,
                server_received_at=ev.server_received_at,
            )
            for ev in event_rows
        ],
        questions=questions,
    )


@router.post(
    "/attempts/{attempt_id}/publish-result",
    response_model=PublishResultResponse,
    dependencies=[Depends(verify_csrf)],
)
async def publish_or_withhold_result(
    attempt_id: UUID,
    payload: PublishResultRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> PublishResultResponse:
    """Publish (RELEASED) or withhold (WITHHELD) a student's final result and notify the student."""
    _require_staff_ops(principal)

    attempt = await db.scalar(select(ExamAttempt).where(ExamAttempt.id == attempt_id))
    if attempt is None:
        raise AppError(
            code="ATTEMPT_NOT_FOUND",
            message="Exam attempt not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    result = await db.scalar(select(AttemptResult).where(AttemptResult.attempt_id == attempt_id))
    if result is None:
        raise AppError(
            code="RESULT_NOT_READY",
            message="Attempt has not been graded yet.",
            status_code=status.HTTP_409_CONFLICT,
        )

    result.release_status = payload.release_status
    if payload.release_status == "RELEASED":
        db.add(
            CandidateNotification(
                user_id=attempt.candidate_user_id,
                category="RESULT",
                title="Final Result Published",
                body=f"Your final assessment result ({result.score}/{result.max_score}) has been published by staff.",
                action_url=f"/candidate/exam/{attempt.id}/result",
            )
        )

    db.add(
        AuditEvent(
            actor_user_id=principal.user_id,
            action=f"RESULT_{payload.release_status}",
            target_type="exam_attempt",
            target_id=str(attempt.id),
            request_id=request_id_ctx.get(),
        )
    )
    await db.commit()
    return PublishResultResponse(attempt_id=attempt.id, release_status=result.release_status)


@router.get("/question-banks/{bank_id}/questions", response_model=list[StaffBankQuestionItem])
async def list_bank_questions(
    bank_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> list[StaffBankQuestionItem]:
    """List questions in a question bank with options and private answer key for staff."""
    _require_staff_ops(principal)

    q_rows = (
        await db.execute(
            select(Question, QuestionVersion, QuestionAnswerKey)
            .join(QuestionVersion, QuestionVersion.id == Question.current_version_id)
            .outerjoin(
                QuestionAnswerKey,
                QuestionAnswerKey.question_version_id == QuestionVersion.id,
            )
            .where(Question.question_bank_id == bank_id)
            .order_by(desc(Question.created_at))
        )
    ).all()

    qv_ids = [qv.id for _, qv, _ in q_rows]
    options_by_qv: dict[UUID, list[StaffPaperOption]] = {}
    opt_key_by_id: dict[UUID, str] = {}
    if qv_ids:
        opt_rows = (
            await db.scalars(
                select(QuestionOption)
                .where(QuestionOption.question_version_id.in_(qv_ids))
                .order_by(QuestionOption.display_order)
            )
        ).all()
        for opt in opt_rows:
            opt_key_by_id[opt.id] = opt.option_key
            options_by_qv.setdefault(opt.question_version_id, []).append(
                StaffPaperOption(
                    option_id=opt.id,
                    option_key=opt.option_key,
                    text=str(opt.content_json.get("text", "")),
                )
            )

    return [
        StaffBankQuestionItem(
            question_id=q.id,
            version_id=qv.id,
            stem=str(qv.stem_json.get("text", "")),
            difficulty=qv.difficulty,
            status=q.status,
            marks=float(key.marks) if key else 1.0,
            correct_option_key=(opt_key_by_id.get(key.correct_option_id) if key else None),
            options=options_by_qv.get(qv.id, []),
        )
        for q, qv, key in q_rows
    ]


@router.post(
    "/assessments/{assessment_id}/assign-all",
    response_model=AssignAllResponse,
    dependencies=[Depends(verify_csrf)],
)
async def assign_assessment_to_all_candidates(
    assessment_id: UUID,
    payload: AssignAllRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> AssignAllResponse:
    """Assign a published assessment to all registered candidates and notify them."""
    _require_staff_ops(principal)

    assessment = await db.scalar(select(Assessment).where(Assessment.id == assessment_id))
    if assessment is None or assessment.status != "PUBLISHED":
        raise AppError(
            code="ASSESSMENT_NOT_PUBLISHED",
            message="Assessment must be published before assigning to candidates.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    candidate_users = (
        await db.scalars(
            select(User)
            .join(UserRole, UserRole.user_id == User.id)
            .join(Role, Role.id == UserRole.role_id)
            .where(Role.code == "CANDIDATE")
        )
    ).all()

    now = datetime.now(UTC)
    assigned_count = 0
    for user in candidate_users:
        existing = await db.scalar(
            select(AssessmentAssignment.id).where(
                AssessmentAssignment.assessment_id == assessment.id,
                AssessmentAssignment.candidate_user_id == user.id,
            )
        )
        if existing is None:
            db.add(
                AssessmentAssignment(
                    assessment_id=assessment.id,
                    candidate_user_id=user.id,
                    institution_id=None,
                    opens_at=now - timedelta(minutes=5),
                    closes_at=now + timedelta(days=max(1, payload.duration_days)),
                    attempt_limit=max(1, payload.attempt_limit),
                    status="PUBLISHED",
                )
            )
            db.add(
                CandidateNotification(
                    user_id=user.id,
                    category="ASSIGNMENT",
                    title="New Assessment Assigned",
                    body=f"{assessment.title} is now open in your portal.",
                    action_url="/candidate/assessments",
                )
            )
            assigned_count += 1

    db.add(
        AuditEvent(
            actor_user_id=principal.user_id,
            action="ASSESSMENT_ASSIGNED_ALL",
            target_type="assessment",
            target_id=str(assessment.id),
            request_id=request_id_ctx.get(),
        )
    )
    await db.commit()
    return AssignAllResponse(assessment_id=assessment.id, assigned_count=assigned_count)


@router.post(
    "/notifications/broadcast",
    response_model=StaffBroadcastNotificationResponse,
    dependencies=[Depends(verify_csrf)],
)
async def broadcast_candidate_notification(
    payload: StaffBroadcastNotificationRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> StaffBroadcastNotificationResponse:
    """Send a notification from staff to all registered candidates or a specific candidate."""
    _require_staff_ops(principal)

    if payload.target_user_id is not None:
        target_ids = [payload.target_user_id]
    else:
        target_ids = list(
            (
                await db.scalars(
                    select(User.id)
                    .join(UserRole, UserRole.user_id == User.id)
                    .join(Role, Role.id == UserRole.role_id)
                    .where(Role.code == "CANDIDATE")
                )
            ).all()
        )

    for uid in target_ids:
        db.add(
            CandidateNotification(
                user_id=uid,
                category=payload.category,
                title=payload.title.strip(),
                body=payload.body.strip(),
                action_url=payload.action_url.strip() if payload.action_url else None,
            )
        )

    db.add(
        AuditEvent(
            actor_user_id=principal.user_id,
            action="NOTIFICATION_BROADCAST",
            target_type="candidate_notification",
            target_id=str(payload.target_user_id) if payload.target_user_id else "ALL",
            request_id=request_id_ctx.get(),
        )
    )
    await db.commit()
    return StaffBroadcastNotificationResponse(sent_count=len(target_ids))


@router.get("/examination-attempts", response_model=ExaminationAttemptsResponse)
async def list_staff_examination_attempts(
    filter_status: str = Query(default="ALL"),
    search: str | None = Query(default=None),
    assessment_id: UUID | None = Query(default=None),
    institution_id: UUID | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    sort_by: str = Query(default="started_at"),
    sort_dir: str = Query(default="desc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _principal: AuthenticatedPrincipal = Depends(require_exam_reports_read),
    db: AsyncSession = Depends(get_db_session),
) -> ExaminationAttemptsResponse:
    """Paginated examination management dashboard with real SQL summary metrics."""
    return await dossier_service.list_examination_attempts(
        db,
        filter_status=filter_status,
        search=search,
        assessment_id=assessment_id,
        institution_id=institution_id,
        date_from=date_from,
        date_to=date_to,
        sort_by=sort_by,
        sort_dir=sort_dir,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/examination-attempts/{attempt_id}/dossier",
    response_model=CandidateDossierResponse,
)
async def get_staff_candidate_dossier(
    attempt_id: UUID,
    principal: AuthenticatedPrincipal = Depends(require_exam_reports_read),
    db: AsyncSession = Depends(get_db_session),
) -> CandidateDossierResponse:
    """Return complete Candidate Examination Dossier for authorized staff."""
    return await dossier_service.get_candidate_dossier(
        db,
        attempt_id=attempt_id,
        staff_user_id=principal.user_id,
        request_id=request_id_ctx.get(),
    )


@router.post(
    "/examination-attempts/{attempt_id}/review",
    response_model=DossierReviewDecisionResponse,
    dependencies=[Depends(verify_csrf)],
)
async def submit_staff_dossier_review(
    attempt_id: UUID,
    payload: DossierReviewDecisionRequest,
    principal: AuthenticatedPrincipal = Depends(require_proctoring_review),
    db: AsyncSession = Depends(get_db_session),
) -> DossierReviewDecisionResponse:
    """Submit a human review decision for an examination dossier."""
    return await dossier_service.decide_attempt_dossier_review(
        db,
        attempt_id=attempt_id,
        staff_user_id=principal.user_id,
        payload=payload,
        request_id=request_id_ctx.get(),
    )
