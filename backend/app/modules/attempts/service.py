"""Server-authoritative attempt state machine, paper generation, and atomic grading."""

import secrets
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from uuid import UUID

from app.core.errors import AppError
from app.models import (
    Assessment,
    AssessmentAssignment,
    AssessmentBlueprint,
    AttemptAnswer,
    AttemptQuestion,
    AttemptQuestionOptionOrder,
    AttemptResult,
    AuditEvent,
    ExamAttempt,
    Question,
    QuestionAnswerKey,
    QuestionOption,
    QuestionVersion,
    StudentProfile,
)
from app.modules.attempts.schemas import (
    AttemptOptionDTO,
    AttemptQuestionDTO,
    AttemptStateResponse,
    SaveAnswerRequest,
)
from fastapi import status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

ALLOWED_ATTEMPT_TRANSITIONS: dict[str, frozenset[str]] = {
    "CREATED": frozenset({"IN_PROGRESS"}),
    "IN_PROGRESS": frozenset({"SUBMITTED", "TIMED_OUT", "AUTO_SUBMITTED"}),
    "SUBMITTED": frozenset({"GRADED"}),
    "TIMED_OUT": frozenset({"GRADED"}),
    "AUTO_SUBMITTED": frozenset({"GRADED"}),
    "GRADED": frozenset({"UNDER_REVIEW", "FINAL"}),
    "UNDER_REVIEW": frozenset({"FINAL"}),
    "FINAL": frozenset(),
}


def validate_attempt_transition(current_status: str, next_status: str) -> None:
    """Enforce explicit attempt state machine transitions."""
    allowed = ALLOWED_ATTEMPT_TRANSITIONS.get(current_status, frozenset())
    if next_status not in allowed:
        raise AppError(
            code="INVALID_ATTEMPT_TRANSITION",
            message=f"Cannot transition attempt from {current_status} to {next_status}.",
            status_code=status.HTTP_409_CONFLICT,
        )


def compute_score(
    *,
    question_ids_and_marks: Sequence[tuple[UUID, float]],
    answers_by_aq_id: dict[UUID, UUID | None],
    keys_by_aq_id: dict[UUID, tuple[UUID, float, float]],
) -> tuple[float, float, int, int, int]:
    """Pure server-side grading calculation returning (score, max_score, correct, wrong, blank)."""
    score = 0.0
    max_score = 0.0
    correct = 0
    incorrect = 0
    unanswered = 0

    for aq_id, marks_snapshot in question_ids_and_marks:
        key_info = keys_by_aq_id.get(aq_id)
        if key_info is None:
            max_score += marks_snapshot
            unanswered += 1
            continue
        correct_opt_id, key_marks, negative_marks = key_info
        effective_marks = key_marks if key_marks > 0 else marks_snapshot
        max_score += effective_marks

        selected = answers_by_aq_id.get(aq_id)
        if selected is None:
            unanswered += 1
        elif selected == correct_opt_id:
            score += effective_marks
            correct += 1
        else:
            score -= negative_marks
            incorrect += 1

    return round(score, 4), round(max_score, 4), correct, incorrect, unanswered


async def _load_attempt_state_dto(
    db: AsyncSession, attempt: ExamAttempt, now: datetime
) -> AttemptStateResponse:
    aq_rows = (
        await db.execute(
            select(AttemptQuestion, QuestionVersion)
            .join(QuestionVersion, QuestionVersion.id == AttemptQuestion.question_version_id)
            .where(AttemptQuestion.attempt_id == attempt.id)
            .order_by(AttemptQuestion.position)
        )
    ).all()

    aq_ids = [aq.id for aq, _ in aq_rows]
    opt_rows = (
        await db.execute(
            select(AttemptQuestionOptionOrder, QuestionOption)
            .join(QuestionOption, QuestionOption.id == AttemptQuestionOptionOrder.option_id)
            .where(AttemptQuestionOptionOrder.attempt_question_id.in_(aq_ids))
            .order_by(AttemptQuestionOptionOrder.display_position)
        )
    ).all()

    opts_by_aq: dict[UUID, list[AttemptOptionDTO]] = {aq_id: [] for aq_id in aq_ids}
    for order_row, opt in opt_rows:
        opts_by_aq[order_row.attempt_question_id].append(
            AttemptOptionDTO(
                option_id=opt.id,
                option_key=opt.option_key,
                content_json=opt.content_json,
                display_position=order_row.display_position,
            )
        )

    ans_rows = (
        await db.execute(select(AttemptAnswer).where(AttemptAnswer.attempt_id == attempt.id))
    ).scalars().all()
    ans_by_aq = {a.attempt_question_id: a for a in ans_rows}

    questions: list[AttemptQuestionDTO] = []
    for aq, qv in aq_rows:
        ans = ans_by_aq.get(aq.id)
        questions.append(
            AttemptQuestionDTO(
                attempt_question_id=aq.id,
                position=aq.position,
                question_type=qv.question_type,
                stem_json=qv.stem_json,
                marks_snapshot=aq.marks_snapshot,
                options=opts_by_aq.get(aq.id, []),
                selected_option_id=ans.selected_option_id if ans else None,
                revision_no=ans.revision_no if ans else 0,
            )
        )

    remaining = max(0, int((attempt.expires_at - now).total_seconds()))
    return AttemptStateResponse(
        attempt_id=attempt.id,
        assignment_id=attempt.assignment_id,
        status=attempt.status,
        started_at=attempt.started_at,
        expires_at=attempt.expires_at,
        server_now=now,
        seconds_remaining=remaining,
        warning_count=attempt.warning_count,
        questions=questions,
    )


async def start_attempt(
    db: AsyncSession,
    *,
    assignment_id: UUID,
    candidate_user_id: UUID,
    idempotency_key: str,
    request_id: str | None = None,
) -> AttemptStateResponse:
    """Start an exam attempt transactionally with idempotency and server randomisation."""
    now = datetime.now(UTC)

    existing_idem = await db.scalar(
        select(ExamAttempt).where(
            ExamAttempt.assignment_id == assignment_id,
            ExamAttempt.candidate_user_id == candidate_user_id,
            ExamAttempt.idempotency_key == idempotency_key,
        )
    )
    if existing_idem is not None:
        return await _load_attempt_state_dto(db, existing_idem, now)

    profile = await db.scalar(
        select(StudentProfile).where(StudentProfile.user_id == candidate_user_id)
    )
    inst_id = profile.institution_id if profile else None
    eligibility = (
        or_(
            AssessmentAssignment.candidate_user_id == candidate_user_id,
            AssessmentAssignment.institution_id == inst_id,
        )
        if inst_id is not None
        else (AssessmentAssignment.candidate_user_id == candidate_user_id)
    )

    assignment = await db.scalar(
        select(AssessmentAssignment)
        .where(AssessmentAssignment.id == assignment_id, eligibility)
        .with_for_update()
    )
    if assignment is None or assignment.status != "PUBLISHED":
        raise AppError(
            code="ASSIGNMENT_NOT_FOUND",
            message="Assessment assignment not found or not available.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    if now < assignment.opens_at or now >= assignment.closes_at:
        raise AppError(
            code="ASSIGNMENT_OUTSIDE_WINDOW",
            message="Assessment is not currently open.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    assessment = await db.scalar(
        select(Assessment).where(Assessment.id == assignment.assessment_id)
    )
    if assessment is None or assessment.status != "PUBLISHED":
        raise AppError(
            code="ASSESSMENT_NOT_AVAILABLE",
            message="Assessment is not published.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    prior_count = (
        await db.scalar(
            select(func.count(ExamAttempt.id)).where(
                ExamAttempt.assignment_id == assignment.id,
                ExamAttempt.candidate_user_id == candidate_user_id,
            )
        )
        or 0
    )
    if prior_count >= assignment.attempt_limit:
        raise AppError(
            code="ATTEMPT_LIMIT_REACHED",
            message="Maximum attempt limit reached for this assignment.",
            status_code=status.HTTP_409_CONFLICT,
        )

    blueprints = (
        await db.execute(
            select(AssessmentBlueprint).where(AssessmentBlueprint.assessment_id == assessment.id)
        )
    ).scalars().all()
    selected_versions: list[tuple[QuestionVersion, float]] = []
    seen_q_ids: set[UUID] = set()

    for bp in blueprints:
        q_stmt = (
            select(QuestionVersion)
            .join(Question, Question.id == QuestionVersion.question_id)
            .where(
                Question.question_bank_id == bp.question_bank_id,
                Question.status == "PUBLISHED",
                QuestionVersion.id == Question.current_version_id,
                QuestionVersion.is_published.is_(True),
            )
        )
        if bp.difficulty != "ANY":
            q_stmt = q_stmt.where(QuestionVersion.difficulty == bp.difficulty)

        pool_versions = [
            qv
            for qv in (await db.execute(q_stmt)).scalars().all()
            if qv.question_id not in seen_q_ids
        ]
        if len(pool_versions) < bp.questions_to_draw:
            raise AppError(
                code="INSUFFICIENT_QUESTIONS",
                message="Not enough published questions to build this assessment.",
                status_code=status.HTTP_409_CONFLICT,
            )
        # Cryptographically secure shuffle
        secrets.SystemRandom().shuffle(pool_versions)
        chosen = pool_versions[: bp.questions_to_draw]
        for qv in chosen:
            seen_q_ids.add(qv.question_id)
            selected_versions.append((qv, bp.marks_per_question))

    secrets.SystemRandom().shuffle(selected_versions)

    attempt = ExamAttempt(
        assignment_id=assignment.id,
        candidate_user_id=candidate_user_id,
        status="IN_PROGRESS",
        started_at=now,
        expires_at=now + timedelta(seconds=assessment.duration_seconds),
        idempotency_key=idempotency_key,
    )
    db.add(attempt)
    await db.flush()

    rng = secrets.SystemRandom()
    for pos, (qv, marks) in enumerate(selected_versions, start=1):
        aq = AttemptQuestion(
            attempt_id=attempt.id,
            question_version_id=qv.id,
            position=pos,
            marks_snapshot=marks,
        )
        db.add(aq)
        await db.flush()

        options = list(
            (
                await db.execute(
                    select(QuestionOption).where(QuestionOption.question_version_id == qv.id)
                )
            )
            .scalars()
            .all()
        )
        rng.shuffle(options)
        for opt_pos, opt in enumerate(options, start=1):
            db.add(
                AttemptQuestionOptionOrder(
                    attempt_question_id=aq.id,
                    option_id=opt.id,
                    display_position=opt_pos,
                )
            )

    db.add(
        AuditEvent(
            actor_user_id=candidate_user_id,
            action="ATTEMPT_STARTED",
            target_type="exam_attempt",
            target_id=str(attempt.id),
            request_id=request_id,
        )
    )
    await db.commit()
    return await _load_attempt_state_dto(db, attempt, now)


async def grade_and_finalize_attempt(
    db: AsyncSession,
    *,
    attempt: ExamAttempt,
    terminal_status: str,
    submission_reason: str,
    now: datetime,
    request_id: str | None = None,
    hold_for_review: bool = False,
) -> AttemptResult:
    """Atomically transition an IN_PROGRESS attempt to terminal status, grade, and finalize."""
    validate_attempt_transition(attempt.status, terminal_status)
    attempt.status = terminal_status
    attempt.submitted_at = now
    attempt.submission_reason = submission_reason

    aq_rows = (
        await db.execute(
            select(AttemptQuestion).where(AttemptQuestion.attempt_id == attempt.id)
        )
    ).scalars().all()
    qv_ids = [aq.question_version_id for aq in aq_rows]

    keys = (
        await db.execute(
            select(QuestionAnswerKey).where(QuestionAnswerKey.question_version_id.in_(qv_ids))
        )
    ).scalars().all()
    keys_by_qv = {
        k.question_version_id: (k.correct_option_id, k.marks, k.negative_marks)
        for k in keys
    }

    ans_rows = (
        await db.execute(select(AttemptAnswer).where(AttemptAnswer.attempt_id == attempt.id))
    ).scalars().all()
    ans_by_aq = {a.attempt_question_id: a.selected_option_id for a in ans_rows}

    keys_by_aq = {
        aq.id: keys_by_qv[aq.question_version_id]
        for aq in aq_rows
        if aq.question_version_id in keys_by_qv
    }
    score, max_score, correct, incorrect, unanswered = compute_score(
        question_ids_and_marks=[(aq.id, aq.marks_snapshot) for aq in aq_rows],
        answers_by_aq_id=ans_by_aq,
        keys_by_aq_id=keys_by_aq,
    )

    result = AttemptResult(
        attempt_id=attempt.id,
        score=score,
        max_score=max_score,
        correct_count=correct,
        incorrect_count=incorrect,
        unanswered_count=unanswered,
        graded_at=now,
        release_status="PENDING_RELEASE",
    )
    db.add(result)

    validate_attempt_transition(attempt.status, "GRADED")
    attempt.status = "GRADED"
    next_status = "UNDER_REVIEW" if hold_for_review else "FINAL"
    validate_attempt_transition(attempt.status, next_status)
    attempt.status = next_status

    db.add(
        AuditEvent(
            actor_user_id=attempt.candidate_user_id,
            action="ATTEMPT_FINALIZED",
            target_type="exam_attempt",
            target_id=str(attempt.id),
            request_id=request_id,
            metadata_json={"submission_reason": submission_reason, "score": score},
        )
    )
    await db.commit()
    return result


async def save_answer(
    db: AsyncSession,
    *,
    attempt_id: UUID,
    attempt_question_id: UUID,
    candidate_user_id: UUID,
    payload: SaveAnswerRequest,
) -> AttemptAnswer:
    """Validate ownership, deadline, option membership, and upsert answer with revision check."""
    now = datetime.now(UTC)
    attempt = await db.scalar(
        select(ExamAttempt)
        .where(
            ExamAttempt.id == attempt_id,
            ExamAttempt.candidate_user_id == candidate_user_id,
        )
        .with_for_update()
    )
    if attempt is None:
        raise AppError(
            code="ATTEMPT_NOT_FOUND",
            message="Exam attempt not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    if attempt.status != "IN_PROGRESS":
        raise AppError(
            code="ATTEMPT_NOT_IN_PROGRESS",
            message="Attempt is no longer accepting answers.",
            status_code=status.HTTP_409_CONFLICT,
        )
    if now >= attempt.expires_at:
        await grade_and_finalize_attempt(
            db,
            attempt=attempt,
            terminal_status="TIMED_OUT",
            submission_reason="DEADLINE_EXPIRED",
            now=now,
        )
        raise AppError(
            code="ATTEMPT_TIMED_OUT",
            message="Exam time has expired; your attempt has been submitted.",
            status_code=status.HTTP_409_CONFLICT,
        )

    aq = await db.scalar(
        select(AttemptQuestion).where(
            AttemptQuestion.id == attempt_question_id,
            AttemptQuestion.attempt_id == attempt.id,
        )
    )
    if aq is None:
        raise AppError(
            code="ATTEMPT_QUESTION_NOT_FOUND",
            message="Question does not belong to this attempt.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    if payload.selected_option_id is not None:
        valid_opt = await db.scalar(
            select(QuestionOption).where(
                QuestionOption.id == payload.selected_option_id,
                QuestionOption.question_version_id == aq.question_version_id,
            )
        )
        if valid_opt is None:
            raise AppError(
                code="INVALID_OPTION",
                message="Selected option does not belong to this question.",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

    existing = await db.scalar(
        select(AttemptAnswer)
        .where(
            AttemptAnswer.attempt_id == attempt.id,
            AttemptAnswer.attempt_question_id == aq.id,
        )
        .with_for_update()
    )
    if existing is not None:
        if (
            payload.expected_revision is not None
            and payload.expected_revision != existing.revision_no
        ):
            raise AppError(
                code="STALE_ANSWER_REVISION",
                message="A newer answer revision is already saved.",
                status_code=status.HTTP_409_CONFLICT,
            )
        existing.selected_option_id = payload.selected_option_id
        existing.revision_no += 1
        existing.saved_at = now
        answer = existing
    else:
        answer = AttemptAnswer(
            attempt_id=attempt.id,
            attempt_question_id=aq.id,
            selected_option_id=payload.selected_option_id,
            revision_no=1,
            saved_at=now,
        )
        db.add(answer)

    await db.commit()
    return answer
