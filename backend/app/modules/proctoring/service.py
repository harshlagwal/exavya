"""Proctoring event ingestion, consent, readiness, evidence, and warning enforcement service."""

import contextlib
from datetime import UTC, datetime, timedelta
from typing import Literal
from uuid import UUID, uuid4

from fastapi import status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.models import (
    AttemptWarning,
    AuditEvent,
    CandidateAppeal,
    ConsentRecord,
    EvidenceObject,
    ExamAttempt,
    ProctoringEvent,
    ProctoringSession,
    ReviewCase,
)
from app.modules.attempts.service import grade_and_finalize_attempt
from app.modules.proctoring.image_processor import (
    InvalidEvidenceImageError,
    validate_and_reencode_evidence_image,
)
from app.modules.proctoring.policy import (
    DEFAULT_WARNING_POLICY,
    WarningPolicyConfig,
    evaluate_event_policy,
)
from app.modules.proctoring.schemas import (
    ConsentCreateRequest,
    CreateAppealRequest,
    EvidenceUploadResponse,
    ProctoringEventRequest,
    ProctoringEventResponse,
    ProctoringSessionRequest,
)
from app.modules.proctoring.storage import (
    EvidenceStorage,
    EvidenceStorageError,
    get_evidence_storage,
)

ELIGIBLE_EVIDENCE_EVENTS = frozenset({"PHONE_LIKE_OBJECT", "MULTIPLE_FACES"})
EVENT_TO_EVIDENCE_TYPE = {
    "PHONE_LIKE_OBJECT": "PHONE_DETECTION",
    "MULTIPLE_FACES": "MULTIPLE_FACES_DETECTION",
}


async def record_consent(
    db: AsyncSession,
    *,
    user_id: UUID,
    payload: ConsentCreateRequest,
    request_id: str | None = None,
) -> ConsentRecord:
    """Persist versioned monitoring consent evidence."""
    record = ConsentRecord(
        user_id=user_id,
        notice_version=payload.notice_version,
        purpose_code=payload.purpose_code,
        capture_mode=payload.capture_mode,
    )
    db.add(record)
    await db.flush()
    db.add(
        AuditEvent(
            actor_user_id=user_id,
            action="CONSENT_ACCEPTED",
            target_type="consent_record",
            target_id=str(record.id),
            request_id=request_id,
        )
    )
    await db.commit()
    return record


async def upsert_proctoring_session(
    db: AsyncSession,
    *,
    attempt_id: UUID,
    candidate_user_id: UUID,
    payload: ProctoringSessionRequest,
    seb_header_verified: bool,
) -> ProctoringSession:
    """Record device readiness and server-verified browser mode (BROWSER_ONLY vs SEB)."""
    attempt = await db.scalar(
        select(ExamAttempt).where(
            ExamAttempt.id == attempt_id,
            ExamAttempt.candidate_user_id == candidate_user_id,
        )
    )
    if attempt is None:
        raise AppError(
            code="ATTEMPT_NOT_FOUND",
            message="Exam attempt not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    browser_mode = "SEB" if (seb_header_verified and payload.seb_version) else "BROWSER_ONLY"
    existing = await db.scalar(
        select(ProctoringSession).where(ProctoringSession.attempt_id == attempt.id)
    )
    if existing is not None:
        existing.camera_state = payload.camera_state
        existing.microphone_state = payload.microphone_state
        existing.browser_mode = browser_mode
        existing.seb_version = payload.seb_version if browser_mode == "SEB" else None
        session_obj = existing
    else:
        session_obj = ProctoringSession(
            attempt_id=attempt.id,
            camera_state=payload.camera_state,
            microphone_state=payload.microphone_state,
            browser_mode=browser_mode,
            seb_version=payload.seb_version if browser_mode == "SEB" else None,
        )
        db.add(session_obj)

    await db.commit()
    return session_obj


async def _ensure_review_case(
    db: AsyncSession,
    *,
    attempt_id: UUID,
    priority: str,
) -> None:
    existing = await db.scalar(select(ReviewCase).where(ReviewCase.attempt_id == attempt_id))
    if existing is None:
        db.add(ReviewCase(attempt_id=attempt_id, status="OPEN", priority=priority))
    elif priority == "HIGH" and existing.priority != "HIGH":
        existing.priority = "HIGH"


async def ingest_proctoring_event(
    db: AsyncSession,
    *,
    attempt_id: UUID,
    candidate_user_id: UUID,
    payload: ProctoringEventRequest,
    request_id: str | None = None,
) -> ProctoringEventResponse:
    """Ingest a validated proctoring event, deduplicate, and evaluate warning policy."""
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
            message="Attempt is no longer active.",
            status_code=status.HTTP_409_CONFLICT,
        )

    if payload.dedupe_key:
        dup = await db.scalar(
            select(ProctoringEvent).where(ProctoringEvent.dedupe_key == payload.dedupe_key)
        )
        if dup is not None:
            return ProctoringEventResponse(
                event_id=dup.id,
                warning_issued=False,
                warning_count=attempt.warning_count,
                attempt_status=attempt.status,
                routed_to_review=False,
            )

    event = ProctoringEvent(
        attempt_id=attempt.id,
        event_type=payload.event_type,
        source=payload.source,
        confidence=payload.confidence,
        client_occurred_at=payload.client_occurred_at,
        server_received_at=now,
        metadata_json=payload.metadata,
        dedupe_key=payload.dedupe_key,
    )
    db.add(event)
    await db.flush()

    last_warning = await db.scalar(
        select(AttemptWarning)
        .where(
            AttemptWarning.attempt_id == attempt.id,
            AttemptWarning.reason_code == payload.event_type,
        )
        .order_by(desc(AttemptWarning.issued_at))
        .limit(1)
    )

    cfg = get_settings()
    policy = WarningPolicyConfig(
        version=DEFAULT_WARNING_POLICY.version,
        max_warnings=cfg.proctoring_max_warnings,
        debounce_seconds=DEFAULT_WARNING_POLICY.debounce_seconds,
        cv_grace_seconds=cfg.proctoring_cv_grace_seconds,
        cv_absence_rearm_seconds=cfg.proctoring_cv_absence_rearm_seconds,
    )

    rearm_ms_raw = payload.metadata.get("rearmed_after_absence_ms")
    rearmed_after_absence = False
    if isinstance(rearm_ms_raw, (int, float)) and not isinstance(rearm_ms_raw, bool):
        rearmed_after_absence = rearm_ms_raw >= cfg.proctoring_cv_absence_rearm_seconds * 1000

    outcome = evaluate_event_policy(
        event_type=payload.event_type,
        source=payload.source,
        confidence=payload.confidence,
        current_warning_count=attempt.warning_count,
        last_same_warning_at=last_warning.issued_at if last_warning else None,
        now=now,
        rearmed_after_absence=rearmed_after_absence,
        policy=policy,
    )

    if outcome.issue_warning:
        attempt.warning_count += 1
        db.add(
            AttemptWarning(
                attempt_id=attempt.id,
                warning_number=attempt.warning_count,
                reason_code=payload.event_type,
                policy_version=policy.version,
                issued_at=now,
                source_event_id=event.id,
            )
        )

    if outcome.route_to_human_review:
        await _ensure_review_case(
            db, attempt_id=attempt.id, priority=outcome.review_priority
        )

    if outcome.trigger_auto_submit:
        await grade_and_finalize_attempt(
            db,
            attempt=attempt,
            terminal_status="AUTO_SUBMITTED",
            submission_reason="WARNING_THRESHOLD_REACHED",
            now=now,
            request_id=request_id,
            hold_for_review=True,
        )
    else:
        await db.commit()

    warning_msg: str | None = None
    if outcome.issue_warning and payload.event_type == "PHONE_LIKE_OBJECT":
        if outcome.trigger_auto_submit:
            warning_msg = (
                "Your assessment has been submitted for review following repeated proctoring "
                "alerts. Your responses have been saved. The final outcome will be available "
                "after staff verification."
            )
        elif attempt.warning_count == 1:
            warning_msg = (
                "Warning 1 of 3: A mobile phone has been detected. Please remove it from "
                "your surroundings. This incident has been recorded."
            )
        elif attempt.warning_count == 2:
            warning_msg = (
                "Warning 2 of 3: Repeated phone detection has been recorded. One final "
                "violation may end your assessment and submit it for staff review."
            )

    return ProctoringEventResponse(
        event_id=event.id,
        warning_issued=outcome.issue_warning,
        warning_count=attempt.warning_count,
        attempt_status=attempt.status,
        routed_to_review=outcome.route_to_human_review,
        warning_message=warning_msg,
    )


async def submit_appeal(
    db: AsyncSession,
    *,
    attempt_id: UUID,
    candidate_user_id: UUID,
    payload: CreateAppealRequest,
    request_id: str | None = None,
) -> CandidateAppeal:
    """Allow the attempt owner to submit an appeal for human review."""
    attempt = await db.scalar(
        select(ExamAttempt).where(
            ExamAttempt.id == attempt_id,
            ExamAttempt.candidate_user_id == candidate_user_id,
        )
    )
    if attempt is None:
        raise AppError(
            code="ATTEMPT_NOT_FOUND",
            message="Exam attempt not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    appeal = CandidateAppeal(
        attempt_id=attempt.id,
        candidate_user_id=candidate_user_id,
        reason=payload.reason.strip(),
        status="OPEN",
    )
    db.add(appeal)
    await db.flush()
    db.add(
        AuditEvent(
            actor_user_id=candidate_user_id,
            action="CANDIDATE_APPEAL_SUBMITTED",
            target_type="candidate_appeal",
            target_id=str(appeal.id),
            request_id=request_id,
        )
    )
    await db.commit()
    return appeal


async def upload_event_evidence(
    db: AsyncSession,
    *,
    attempt_id: UUID,
    event_id: UUID,
    candidate_user_id: UUID,
    raw_bytes: bytes,
    camera_source: Literal["LAPTOP", "PHONE_COMPANION", "UNKNOWN"] = "LAPTOP",
    captured_at: datetime | None = None,
    request_id: str | None = None,
    storage: EvidenceStorage | None = None,
    settings: Settings | None = None,
) -> EvidenceUploadResponse:
    """Validate, re-encode, store privately, and persist metadata for one proctoring event."""
    cfg = settings or get_settings()
    store = storage or get_evidence_storage(cfg)

    attempt = await db.scalar(
        select(ExamAttempt).where(
            ExamAttempt.id == attempt_id,
            ExamAttempt.candidate_user_id == candidate_user_id,
        )
    )
    if attempt is None:
        raise AppError(
            code="ATTEMPT_NOT_FOUND",
            message="Exam attempt not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    if attempt.status != "IN_PROGRESS":
        # Narrowly scoped post-termination exception for the exact final warning snapshot
        within_window = (
            attempt.status in {"UNDER_REVIEW", "AUTO_SUBMITTED"}
            and attempt.submission_reason == "WARNING_THRESHOLD_REACHED"
            and attempt.submitted_at is not None
            and (datetime.now(UTC) - attempt.submitted_at).total_seconds()
            <= cfg.evidence_post_termination_window_seconds
        )
        if not within_window:
            raise AppError(
                code="ATTEMPT_NOT_IN_PROGRESS",
                message="Attempt is no longer active for evidence upload.",
                status_code=status.HTTP_409_CONFLICT,
            )
        final_warning = await db.scalar(
            select(AttemptWarning).where(
                AttemptWarning.attempt_id == attempt.id,
                AttemptWarning.source_event_id == event_id,
                AttemptWarning.warning_number >= cfg.proctoring_max_warnings,
            )
        )
        if final_warning is None:
            raise AppError(
                code="ATTEMPT_NOT_IN_PROGRESS",
                message=(
                    "Only the final termination-triggering event accepts post-termination upload."
                ),
                status_code=status.HTTP_409_CONFLICT,
            )

    event = await db.scalar(
        select(ProctoringEvent).where(
            ProctoringEvent.id == event_id,
            ProctoringEvent.attempt_id == attempt.id,
        )
    )
    if event is None:
        raise AppError(
            code="EVENT_NOT_FOUND",
            message="Proctoring event not found for this attempt.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    if event.event_type not in ELIGIBLE_EVIDENCE_EVENTS:
        raise AppError(
            code="EVENT_NOT_ELIGIBLE",
            message="This proctoring event type does not accept snapshot evidence.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    evidence_type = EVENT_TO_EVIDENCE_TYPE[event.event_type]
    existing = await db.scalar(
        select(EvidenceObject).where(
            EvidenceObject.event_id == event.id,
            EvidenceObject.evidence_type == evidence_type,
        )
    )
    if existing is not None and existing.storage_status == "AVAILABLE":
        return EvidenceUploadResponse(
            evidence_id=existing.id,
            attempt_id=existing.attempt_id,
            event_id=event.id,
            evidence_type=existing.evidence_type,
            storage_status=existing.storage_status,
            sha256=existing.sha256,
            content_type=existing.content_type,
            size_bytes=existing.size_bytes,
            width=existing.width,
            height=existing.height,
            camera_source=existing.camera_source,
            duplicate=True,
        )

    try:
        processed = validate_and_reencode_evidence_image(
            raw_bytes,
            max_bytes=cfg.evidence_max_bytes,
        )
    except InvalidEvidenceImageError as exc:
        raise AppError(
            code="INVALID_EVIDENCE_IMAGE",
            message=str(exc),
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        ) from exc

    now = datetime.now(UTC)
    retention_until = now + timedelta(days=cfg.evidence_retention_days)
    object_key = f"attempts/{attempt.id}/{event.id}/{uuid4().hex}.jpg"

    try:
        store.put_bytes(object_key, processed.data, processed.content_type)
    except EvidenceStorageError as exc:
        if existing is None:
            failed_row = EvidenceObject(
                id=uuid4(),
                attempt_id=attempt.id,
                event_id=event.id,
                candidate_user_id=candidate_user_id,
                evidence_type=evidence_type,
                object_key=f"failed/{attempt.id}/{event.id}/{uuid4().hex}",
                sha256=processed.sha256,
                content_type=processed.content_type,
                size_bytes=0,
                width=processed.width,
                height=processed.height,
                confidence=event.confidence,
                camera_source=camera_source,
                captured_at=captured_at,
                received_at=now,
                storage_status="FAILED",
                review_status="PENDING",
                retention_until=retention_until,
            )
            db.add(failed_row)
            await db.commit()
        raise AppError(
            code="EVIDENCE_STORAGE_UNAVAILABLE",
            message="Evidence storage is temporarily unavailable.",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        ) from exc

    try:
        if existing is not None:
            existing.object_key = object_key
            existing.sha256 = processed.sha256
            existing.content_type = processed.content_type
            existing.size_bytes = len(processed.data)
            existing.width = processed.width
            existing.height = processed.height
            existing.confidence = event.confidence
            existing.camera_source = camera_source
            existing.captured_at = captured_at
            existing.received_at = now
            existing.storage_status = "AVAILABLE"
            existing.retention_until = retention_until
            record = existing
        else:
            record = EvidenceObject(
                id=uuid4(),
                attempt_id=attempt.id,
                event_id=event.id,
                candidate_user_id=candidate_user_id,
                evidence_type=evidence_type,
                object_key=object_key,
                sha256=processed.sha256,
                content_type=processed.content_type,
                size_bytes=len(processed.data),
                width=processed.width,
                height=processed.height,
                confidence=event.confidence,
                camera_source=camera_source,
                captured_at=captured_at,
                received_at=now,
                storage_status="AVAILABLE",
                review_status="PENDING",
                retention_until=retention_until,
            )
            db.add(record)

        await db.flush()
        db.add(
            AuditEvent(
                actor_user_id=candidate_user_id,
                action="EVIDENCE_UPLOADED",
                target_type="evidence_object",
                target_id=str(record.id),
                request_id=request_id,
                metadata_json={
                    "attempt_id": str(attempt.id),
                    "event_id": str(event.id),
                    "camera_source": camera_source,
                },
            )
        )
        await db.commit()
    except Exception:
        await db.rollback()
        with contextlib.suppress(EvidenceStorageError):
            store.delete(object_key)
        raise

    return EvidenceUploadResponse(
        evidence_id=record.id,
        attempt_id=record.attempt_id,
        event_id=event.id,
        evidence_type=record.evidence_type,
        storage_status=record.storage_status,
        sha256=record.sha256,
        content_type=record.content_type,
        size_bytes=record.size_bytes,
        width=record.width,
        height=record.height,
        camera_source=record.camera_source,
        duplicate=False,
    )


async def retrieve_staff_evidence(
    db: AsyncSession,
    *,
    evidence_id: UUID,
    staff_user_id: UUID,
    request_id: str | None = None,
    storage: EvidenceStorage | None = None,
    settings: Settings | None = None,
) -> tuple[bytes, str]:
    """Retrieve private evidence bytes for authorized staff and log audit access."""
    cfg = settings or get_settings()
    store = storage or get_evidence_storage(cfg)

    record = await db.scalar(select(EvidenceObject).where(EvidenceObject.id == evidence_id))
    if record is None or record.deleted_at is not None or record.storage_status != "AVAILABLE":
        raise AppError(
            code="EVIDENCE_NOT_FOUND",
            message="Evidence snapshot not found or unavailable.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    now = datetime.now(UTC)
    if record.retention_until <= now:
        raise AppError(
            code="EVIDENCE_EXPIRED",
            message="Evidence snapshot has expired under retention policy.",
            status_code=status.HTTP_410_GONE,
        )

    data = store.get_bytes(record.object_key)
    if data is None:
        raise AppError(
            code="EVIDENCE_NOT_FOUND",
            message="Evidence binary object is missing from storage.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    db.add(
        AuditEvent(
            actor_user_id=staff_user_id,
            action="EVIDENCE_ACCESSED",
            target_type="evidence_object",
            target_id=str(record.id),
            request_id=request_id,
            metadata_json={"attempt_id": str(record.attempt_id)},
        )
    )
    await db.commit()
    return data, record.content_type
