"""Service layer for Phase 4 Candidate Examination Reports & Secure Publication."""

from __future__ import annotations

import hashlib
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from fastapi import status
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.models import (
    Assessment,
    AssessmentAssignment,
    AttemptResult,
    AttemptWarning,
    AuditEvent,
    CandidateExaminationReport,
    CandidateNotification,
    EvidenceObject,
    ExamAttempt,
    Institution,
    ProctoringEvent,
    ReviewCase,
    StudentProfile,
    Subject,
    User,
)
from app.modules.proctoring.storage import EvidenceStorageError, get_evidence_storage
from app.modules.reports.pdf_builder import (
    MAX_REPORT_EVIDENCE_IMAGES,
    PdfEvidenceItem,
    PdfIncidentRow,
    PdfReportInput,
    build_candidate_report_pdf,
)
from app.modules.reports.schemas import (
    CandidateReportItem,
    ReportEligibilityResponse,
    ReportVersionItem,
    StaffAttemptReportOverview,
)

REPORT_RETENTION_DAYS = 365


def _to_version_item(row: CandidateExaminationReport) -> ReportVersionItem:
    return ReportVersionItem(
        id=row.id,
        attempt_id=row.attempt_id,
        candidate_user_id=row.candidate_user_id,
        report_version=row.report_version,
        report_status=row.report_status,
        pdf_sha256=row.pdf_sha256,
        pdf_size_bytes=row.pdf_size_bytes,
        selected_evidence_ids=list(row.selected_evidence_ids or []),
        release_status_snapshot=row.release_status_snapshot,
        review_decision_snapshot=row.review_decision_snapshot,
        staff_explanation_snapshot=row.staff_explanation_snapshot,
        publication_reason=row.publication_reason,
        revocation_reason=row.revocation_reason,
        generated_at=row.generated_at,
        published_at=row.published_at,
        superseded_at=row.superseded_at,
        revoked_at=row.revoked_at,
        retention_until=row.retention_until,
    )


async def evaluate_report_eligibility(
    db: AsyncSession,
    *,
    attempt_id: UUID,
) -> tuple[ExamAttempt, AttemptResult | None, ReviewCase | None, ReportEligibilityResponse]:
    """Evaluate strict server-side eligibility for draft generation and final publication."""
    attempt = await db.scalar(select(ExamAttempt).where(ExamAttempt.id == attempt_id))
    if attempt is None:
        raise AppError(
            code="ATTEMPT_NOT_FOUND",
            message="Exam attempt not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    result = await db.scalar(select(AttemptResult).where(AttemptResult.attempt_id == attempt.id))
    review = await db.scalar(select(ReviewCase).where(ReviewCase.attempt_id == attempt.id))

    blocking: list[str] = []
    submitted = attempt.status not in ("CREATED", "IN_PROGRESS")
    if not submitted:
        blocking.append("Assessment attempt is still in progress or not submitted.")

    if result is None:
        blocking.append("Assessment grading record is missing.")
    elif result.release_status != "RELEASED":
        blocking.append(
            f"Academic result is not officially released (status: {result.release_status})."
        )

    if review is not None and review.status != "CLOSED":
        blocking.append(f"Proctoring review case is unresolved (status: {review.status}).")

    return (
        attempt,
        result,
        review,
        ReportEligibilityResponse(
            eligible_for_publication=len(blocking) == 0,
            eligible_for_draft=submitted,
            blocking_reasons=blocking,
            attempt_status=attempt.status,
            release_status=result.release_status if result else None,
            review_status=review.status if review else None,
            review_decision=review.decision if review else None,
        ),
    )


async def get_staff_attempt_report_overview(
    db: AsyncSession,
    *,
    attempt_id: UUID,
) -> StaffAttemptReportOverview:
    """Return report eligibility and all historical report versions for an attempt."""
    _, _, _, eligibility = await evaluate_report_eligibility(db, attempt_id=attempt_id)
    rows = (
        await db.scalars(
            select(CandidateExaminationReport)
            .where(CandidateExaminationReport.attempt_id == attempt_id)
            .order_by(desc(CandidateExaminationReport.report_version))
        )
    ).all()
    return StaffAttemptReportOverview(
        eligibility=eligibility,
        reports=[_to_version_item(r) for r in rows],
    )


async def generate_draft_report(
    db: AsyncSession,
    *,
    attempt_id: UUID,
    staff_user_id: UUID,
    selected_evidence_ids: list[UUID],
    staff_explanation: str | None = None,
    request_id: str | None = None,
) -> ReportVersionItem:
    """Generate a deterministic PDF report draft stored in private object storage."""
    if len(selected_evidence_ids) > MAX_REPORT_EVIDENCE_IMAGES:
        raise AppError(
            code="TOO_MANY_EVIDENCE_IMAGES",
            message=f"At most {MAX_REPORT_EVIDENCE_IMAGES} evidence images may be included.",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        )

    attempt, result, review, eligibility = await evaluate_report_eligibility(
        db, attempt_id=attempt_id
    )
    if not eligibility.eligible_for_draft:
        raise AppError(
            code="ATTEMPT_NOT_SUBMITTED",
            message="Cannot generate a report while the assessment is still in progress.",
            status_code=status.HTTP_409_CONFLICT,
        )

    # Validate selected evidence belongs strictly to this attempt and is not deleted
    unique_ev_ids = list(dict.fromkeys(selected_evidence_ids))
    selected_ev_rows: list[EvidenceObject] = []
    if unique_ev_ids:
        ev_rows = (
            await db.scalars(
                select(EvidenceObject).where(
                    EvidenceObject.id.in_(unique_ev_ids),
                    EvidenceObject.attempt_id == attempt.id,
                )
            )
        ).all()
        ev_by_id = {ev.id: ev for ev in ev_rows}
        if len(ev_by_id) != len(unique_ev_ids):
            raise AppError(
                code="INVALID_EVIDENCE_SELECTION",
                message="One or more selected evidence items do not belong to this attempt.",
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )
        for ev_id in unique_ev_ids:
            ev = ev_by_id[ev_id]
            if ev.storage_status == "DELETED" or ev.deleted_at is not None:
                raise AppError(
                    code="EVIDENCE_DELETED",
                    message="Deleted evidence cannot be selected for a candidate report.",
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                )
            selected_ev_rows.append(ev)

    # Load candidate & assessment metadata from authoritative DB records
    user = await db.scalar(select(User).where(User.id == attempt.candidate_user_id))
    profile = await db.scalar(
        select(StudentProfile).where(StudentProfile.user_id == attempt.candidate_user_id)
    )
    institution = (
        await db.scalar(select(Institution).where(Institution.id == profile.institution_id))
        if profile and profile.institution_id
        else None
    )
    assignment = await db.scalar(
        select(AssessmentAssignment).where(AssessmentAssignment.id == attempt.assignment_id)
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

    events = (
        await db.scalars(
            select(ProctoringEvent)
            .where(ProctoringEvent.attempt_id == attempt.id)
            .order_by(ProctoringEvent.server_received_at)
        )
    ).all()
    warnings = (
        await db.scalars(select(AttemptWarning).where(AttemptWarning.attempt_id == attempt.id))
    ).all()
    all_evidences = (
        await db.scalars(select(EvidenceObject).where(EvidenceObject.attempt_id == attempt.id))
    ).all()

    warn_by_event = {
        w.source_event_id: w.warning_number for w in warnings if w.source_event_id
    }
    ev_by_event = {ev.event_id: ev for ev in all_evidences if ev.event_id is not None}

    incidents: list[PdfIncidentRow] = []
    for idx, pev in enumerate(events, start=1):
        linked_ev = ev_by_event.get(pev.id)
        cam_source = linked_ev.camera_source if linked_ev else "BROWSER"
        ev_avail = linked_ev.storage_status if linked_ev else "NONE"
        staff_res = (
            linked_ev.review_status
            if linked_ev
            else (review.decision if review and review.decision else "NO_ACTION")
        )
        conf_note = (
            f"AI observation (confidence {pev.confidence:.2f})"
            if pev.confidence is not None
            else f"Client/system signal ({pev.source})"
        )
        incidents.append(
            PdfIncidentRow(
                incident_ref=f"INC-{idx:03d}",
                event_type=pev.event_type,
                timestamp=pev.server_received_at,
                warning_number=warn_by_event.get(pev.id),
                ai_description=conf_note,
                camera_source=cam_source,
                evidence_status=ev_avail,
                staff_review_result=staff_res,
            )
        )

    now = datetime.now(UTC)
    storage = get_evidence_storage()
    pdf_evidences: list[PdfEvidenceItem] = []
    for ev in selected_ev_rows:
        expired = ev.retention_until < now
        raw_bytes: bytes | None = None
        unavailable_reason: str | None = None
        if expired:
            unavailable_reason = "Evidence photograph expired under retention policy."
        elif ev.storage_status != "AVAILABLE":
            unavailable_reason = f"Evidence photograph unavailable (status: {ev.storage_status})."
        else:
            try:
                raw_bytes = storage.get_bytes(ev.object_key)
                if raw_bytes is None:
                    unavailable_reason = "Evidence photograph missing from private storage."
            except EvidenceStorageError:
                unavailable_reason = "Evidence photograph could not be retrieved from storage."

        if ev.review_status == "DISMISSED":
            staff_decision = "DISMISSED — No misconduct confirmed"
            label = "AI Detection (Dismissed by Staff)"
        elif ev.review_status == "INCONCLUSIVE":
            staff_decision = "INCONCLUSIVE — Not confirmed as misconduct"
            label = "AI Detection (Inconclusive)"
        elif ev.review_status == "CONFIRMED":
            staff_decision = "CONFIRMED — Staff-reviewed finding"
            label = "Human-Reviewed Finding"
        else:
            staff_decision = f"{ev.review_status} — Advisory AI detection"
            label = "AI Detection (Pending Human Review)"

        pdf_evidences.append(
            PdfEvidenceItem(
                evidence_id=str(ev.id),
                event_id=str(ev.event_id) if ev.event_id else None,
                captured_at=ev.captured_at or ev.received_at,
                camera_source=ev.camera_source,
                label=label,
                staff_decision=staff_decision,
                image_bytes=raw_bytes,
                unavailable_reason=unavailable_reason,
            )
        )

    max_ver = await db.scalar(
        select(func.max(CandidateExaminationReport.report_version)).where(
            CandidateExaminationReport.attempt_id == attempt.id
        )
    )
    next_version = int(max_ver or 0) + 1
    report_id = uuid4()
    report_status = "READY_FOR_PUBLICATION" if eligibility.eligible_for_publication else "DRAFT"

    candidate_safe_explanation = (
        staff_explanation.strip()
        if staff_explanation and staff_explanation.strip()
        else (review.decision_reason if review else None)
    )
    final_decision = (
        review.decision
        if review and review.decision
        else ("NO_REVIEW_REQUIRED" if review is None else f"PENDING ({review.status})")
    )
    released = result is not None and result.release_status == "RELEASED"
    final_outcome_note = (
        "Academic result officially released."
        if released
        else "Academic result remains pending official release."
    )

    pdf_input = PdfReportInput(
        report_id=str(report_id),
        report_version=next_version,
        report_status=report_status,
        generated_at=now,
        candidate_name=profile.full_name
        if profile
        else (user.email_normalized if user else "Candidate"),
        candidate_identifier=(
            user.email_normalized if user else str(attempt.candidate_user_id)
        ),
        institution_name=institution.canonical_name if institution else None,
        assessment_title=assessment.title if assessment else "Assessment",
        subject_name=subject.name if subject else "General",
        attempt_id=str(attempt.id),
        assessment_date=attempt.started_at,
        submission_date=attempt.submitted_at,
        submission_status=attempt.status,
        release_status=result.release_status if result else None,
        score=result.score if released and result else None,
        max_score=result.max_score if released and result else None,
        correct_count=result.correct_count if released and result else None,
        incorrect_count=result.incorrect_count if released and result else None,
        unanswered_count=result.unanswered_count if released and result else None,
        released_at=result.graded_at if released and result else None,
        incidents=incidents,
        evidences=pdf_evidences,
        final_review_decision=final_decision,
        staff_explanation=candidate_safe_explanation,
        review_completed_at=review.reviewed_at if review else None,
        final_outcome_note=final_outcome_note,
        appeal_available=True,
        appeal_route="/candidate/appeals",
    )

    pdf_bytes, sha256_hex = build_candidate_report_pdf(pdf_input)
    object_key = f"reports/{attempt.id}/{report_id}_v{next_version}.pdf"
    try:
        storage.put_bytes(object_key, pdf_bytes, "application/pdf")
    except EvidenceStorageError as exc:
        raise AppError(
            code="REPORT_STORAGE_FAILED",
            message="Failed to store generated report PDF in private storage.",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        ) from exc

    row = CandidateExaminationReport(
        id=report_id,
        attempt_id=attempt.id,
        candidate_user_id=attempt.candidate_user_id,
        report_version=next_version,
        report_status=report_status,
        pdf_object_key=object_key,
        pdf_sha256=sha256_hex,
        pdf_size_bytes=len(pdf_bytes),
        selected_evidence_ids=[str(eid) for eid in unique_ev_ids],
        release_status_snapshot=result.release_status if result else None,
        review_decision_snapshot=final_decision,
        staff_explanation_snapshot=candidate_safe_explanation,
        generated_by=staff_user_id,
        generated_at=now,
        retention_until=now + timedelta(days=REPORT_RETENTION_DAYS),
    )
    db.add(row)
    db.add(
        AuditEvent(
            actor_user_id=staff_user_id,
            action="REPORT_GENERATED",
            target_type="candidate_examination_report",
            target_id=str(report_id),
            request_id=request_id,
            metadata_json={
                "attempt_id": str(attempt.id),
                "version": next_version,
                "status": report_status,
                "sha256": sha256_hex,
            },
        )
    )
    if unique_ev_ids:
        db.add(
            AuditEvent(
                actor_user_id=staff_user_id,
                action="EVIDENCE_SELECTED_FOR_REPORT",
                target_type="candidate_examination_report",
                target_id=str(report_id),
                request_id=request_id,
                metadata_json={
                    "attempt_id": str(attempt.id),
                    "evidence_ids": [str(eid) for eid in unique_ev_ids],
                },
            )
        )
    await db.commit()
    return _to_version_item(row)


async def preview_draft_report_pdf(
    db: AsyncSession,
    *,
    attempt_id: UUID,
    report_id: UUID,
    staff_user_id: UUID,
    request_id: str | None = None,
) -> tuple[bytes, str]:
    """Stream stored PDF bytes for internal staff preview and audit the preview."""
    row = await db.scalar(
        select(CandidateExaminationReport).where(
            CandidateExaminationReport.id == report_id,
            CandidateExaminationReport.attempt_id == attempt_id,
        )
    )
    if row is None:
        raise AppError(
            code="REPORT_NOT_FOUND",
            message="Examination report not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    storage = get_evidence_storage()
    try:
        pdf_bytes = storage.get_bytes(row.pdf_object_key)
    except EvidenceStorageError as exc:
        raise AppError(
            code="REPORT_STORAGE_UNAVAILABLE",
            message="Unable to read stored report PDF.",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        ) from exc

    if pdf_bytes is None:
        raise AppError(
            code="REPORT_BINARY_MISSING",
            message="Stored report PDF is missing from private storage.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    if hashlib.sha256(pdf_bytes).hexdigest() != row.pdf_sha256:
        raise AppError(
            code="REPORT_INTEGRITY_MISMATCH",
            message="Report binary integrity check failed.",
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    db.add(
        AuditEvent(
            actor_user_id=staff_user_id,
            action="REPORT_DRAFT_PREVIEWED",
            target_type="candidate_examination_report",
            target_id=str(row.id),
            request_id=request_id,
            metadata_json={"attempt_id": str(attempt_id), "version": row.report_version},
        )
    )
    await db.commit()
    filename = f"exavya_report_{attempt_id}_v{row.report_version}.pdf"
    return pdf_bytes, filename


async def publish_report(
    db: AsyncSession,
    *,
    attempt_id: UUID,
    report_id: UUID,
    staff_user_id: UUID,
    publication_reason: str,
    confirm_publication: bool,
    request_id: str | None = None,
) -> ReportVersionItem:
    """Approve and publish a candidate report, superseding any prior published version."""
    if not confirm_publication:
        raise AppError(
            code="PUBLICATION_CONFIRMATION_REQUIRED",
            message="Explicit confirmation is required to publish a candidate report.",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        )

    reason = publication_reason.strip()
    if len(reason) < 5:
        raise AppError(
            code="INVALID_PUBLICATION_REASON",
            message="Publication reason must be at least 5 characters.",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        )

    row = await db.scalar(
        select(CandidateExaminationReport)
        .where(
            CandidateExaminationReport.id == report_id,
            CandidateExaminationReport.attempt_id == attempt_id,
        )
        .with_for_update()
    )
    if row is None:
        raise AppError(
            code="REPORT_NOT_FOUND",
            message="Examination report not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    if row.report_status in ("PUBLISHED", "SUPERSEDED", "REVOKED"):
        raise AppError(
            code="REPORT_STATE_INVALID",
            message=f"Report in status {row.report_status} cannot be published.",
            status_code=status.HTTP_409_CONFLICT,
        )

    _, result, _, eligibility = await evaluate_report_eligibility(db, attempt_id=attempt_id)
    if not eligibility.eligible_for_publication:
        raise AppError(
            code="REPORT_NOT_ELIGIBLE",
            message="Report is not eligible for publication: "
            + "; ".join(eligibility.blocking_reasons),
            status_code=status.HTTP_409_CONFLICT,
        )

    # Reject publication if the draft snapshot was generated before result release
    if row.release_status_snapshot != "RELEASED" and (
        result is None or result.release_status != "RELEASED"
    ):
        raise AppError(
            code="RESULT_NOT_RELEASED",
            message="Cannot publish report before academic result is released.",
            status_code=status.HTTP_409_CONFLICT,
        )
    if row.release_status_snapshot != "RELEASED":
        raise AppError(
            code="STALE_REPORT_DRAFT",
            message=(
                "Draft was generated before result release. "
                "Generate a fresh draft before publishing."
            ),
            status_code=status.HTTP_409_CONFLICT,
        )

    now = datetime.now(UTC)

    prior_published = (
        await db.scalars(
            select(CandidateExaminationReport)
            .where(
                CandidateExaminationReport.attempt_id == attempt_id,
                CandidateExaminationReport.report_status == "PUBLISHED",
                CandidateExaminationReport.id != row.id,
            )
            .with_for_update()
        )
    ).all()
    for prev in prior_published:
        prev.report_status = "SUPERSEDED"
        prev.superseded_at = now
        db.add(
            AuditEvent(
                actor_user_id=staff_user_id,
                action="REPORT_SUPERSEDED",
                target_type="candidate_examination_report",
                target_id=str(prev.id),
                request_id=request_id,
                metadata_json={"superseded_by": str(row.id), "attempt_id": str(attempt_id)},
            )
        )

    row.report_status = "PUBLISHED"
    row.published_by = staff_user_id
    row.published_at = now
    row.publication_reason = reason

    db.add(
        AuditEvent(
            actor_user_id=staff_user_id,
            action="REPORT_APPROVED",
            target_type="candidate_examination_report",
            target_id=str(row.id),
            request_id=request_id,
            metadata_json={"attempt_id": str(attempt_id), "reason": reason},
        )
    )
    db.add(
        AuditEvent(
            actor_user_id=staff_user_id,
            action="REPORT_PUBLISHED",
            target_type="candidate_examination_report",
            target_id=str(row.id),
            request_id=request_id,
            metadata_json={
                "attempt_id": str(attempt_id),
                "version": row.report_version,
                "sha256": row.pdf_sha256,
            },
        )
    )
    await db.commit()

    # Notification failure must never roll back an already valid publication
    try:
        db.add(
            CandidateNotification(
                user_id=row.candidate_user_id,
                category="REPORT",
                title="Examination Report Published",
                body=(
                    f"Your official examination report (v{row.report_version}) "
                    "is now available in your Candidate Portal."
                ),
                action_url="/candidate/reports",
            )
        )
        await db.commit()
    except Exception:
        await db.rollback()

    return _to_version_item(row)


async def revoke_report(
    db: AsyncSession,
    *,
    attempt_id: UUID,
    report_id: UUID,
    staff_user_id: UUID,
    revocation_reason: str,
    request_id: str | None = None,
) -> ReportVersionItem:
    """Revoke a published candidate report so it is no longer accessible to the candidate."""
    reason = revocation_reason.strip()
    if len(reason) < 5:
        raise AppError(
            code="INVALID_REVOCATION_REASON",
            message="Revocation reason must be at least 5 characters.",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        )

    row = await db.scalar(
        select(CandidateExaminationReport)
        .where(
            CandidateExaminationReport.id == report_id,
            CandidateExaminationReport.attempt_id == attempt_id,
        )
        .with_for_update()
    )
    if row is None:
        raise AppError(
            code="REPORT_NOT_FOUND",
            message="Examination report not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    if row.report_status != "PUBLISHED":
        raise AppError(
            code="REPORT_NOT_PUBLISHED",
            message="Only a currently published report can be revoked.",
            status_code=status.HTTP_409_CONFLICT,
        )

    now = datetime.now(UTC)
    row.report_status = "REVOKED"
    row.revoked_by = staff_user_id
    row.revoked_at = now
    row.revocation_reason = reason

    db.add(
        AuditEvent(
            actor_user_id=staff_user_id,
            action="REPORT_REVOKED",
            target_type="candidate_examination_report",
            target_id=str(row.id),
            request_id=request_id,
            metadata_json={"attempt_id": str(attempt_id), "reason": reason},
        )
    )
    await db.commit()
    return _to_version_item(row)


async def list_candidate_reports(
    db: AsyncSession,
    *,
    candidate_user_id: UUID,
) -> list[CandidateReportItem]:
    """List only PUBLISHED reports belonging to the authenticated candidate."""
    stmt = (
        select(
            CandidateExaminationReport,
            ExamAttempt,
            Assessment,
            Subject,
            AttemptResult,
        )
        .join(ExamAttempt, ExamAttempt.id == CandidateExaminationReport.attempt_id)
        .join(AssessmentAssignment, AssessmentAssignment.id == ExamAttempt.assignment_id)
        .join(Assessment, Assessment.id == AssessmentAssignment.assessment_id)
        .join(Subject, Subject.id == Assessment.subject_id)
        .outerjoin(AttemptResult, AttemptResult.attempt_id == ExamAttempt.id)
        .where(
            CandidateExaminationReport.candidate_user_id == candidate_user_id,
            CandidateExaminationReport.report_status == "PUBLISHED",
        )
        .order_by(desc(CandidateExaminationReport.published_at))
    )
    rows = (await db.execute(stmt)).all()
    items: list[CandidateReportItem] = []
    for rep, attempt, assessment, subject, result in rows:
        released = result is not None and result.release_status == "RELEASED"
        items.append(
            CandidateReportItem(
                id=rep.id,
                attempt_id=rep.attempt_id,
                assessment_title=assessment.title,
                subject_name=subject.name,
                attempt_date=attempt.started_at,
                report_version=rep.report_version,
                report_status=rep.report_status,
                published_at=rep.published_at or rep.generated_at,
                review_decision=rep.review_decision_snapshot,
                staff_explanation=rep.staff_explanation_snapshot,
                release_status=result.release_status if result else None,
                score=result.score if released and result else None,
                max_score=result.max_score if released and result else None,
                pdf_sha256=rep.pdf_sha256,
                pdf_size_bytes=rep.pdf_size_bytes,
                selected_evidence_count=len(rep.selected_evidence_ids or []),
            )
        )
    return items


async def get_candidate_report(
    db: AsyncSession,
    *,
    report_id: UUID,
    candidate_user_id: UUID,
    request_id: str | None = None,
) -> CandidateReportItem:
    """Return a single PUBLISHED report owned by the candidate and log access."""
    row = await db.execute(
        select(
            CandidateExaminationReport,
            ExamAttempt,
            Assessment,
            Subject,
            AttemptResult,
        )
        .join(ExamAttempt, ExamAttempt.id == CandidateExaminationReport.attempt_id)
        .join(AssessmentAssignment, AssessmentAssignment.id == ExamAttempt.assignment_id)
        .join(Assessment, Assessment.id == AssessmentAssignment.assessment_id)
        .join(Subject, Subject.id == Assessment.subject_id)
        .outerjoin(AttemptResult, AttemptResult.attempt_id == ExamAttempt.id)
        .where(
            CandidateExaminationReport.id == report_id,
            CandidateExaminationReport.candidate_user_id == candidate_user_id,
            CandidateExaminationReport.report_status == "PUBLISHED",
        )
    )
    tuple_row = row.first()
    if tuple_row is None:
        raise AppError(
            code="REPORT_NOT_FOUND",
            message="Published examination report not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    rep, attempt, assessment, subject, result = tuple_row
    released = result is not None and result.release_status == "RELEASED"

    db.add(
        AuditEvent(
            actor_user_id=candidate_user_id,
            action="CANDIDATE_REPORT_ACCESSED",
            target_type="candidate_examination_report",
            target_id=str(rep.id),
            request_id=request_id,
            metadata_json={"attempt_id": str(rep.attempt_id), "version": rep.report_version},
        )
    )
    await db.commit()

    return CandidateReportItem(
        id=rep.id,
        attempt_id=rep.attempt_id,
        assessment_title=assessment.title,
        subject_name=subject.name,
        attempt_date=attempt.started_at,
        report_version=rep.report_version,
        report_status=rep.report_status,
        published_at=rep.published_at or rep.generated_at,
        review_decision=rep.review_decision_snapshot,
        staff_explanation=rep.staff_explanation_snapshot,
        release_status=result.release_status if result else None,
        score=result.score if released and result else None,
        max_score=result.max_score if released and result else None,
        pdf_sha256=rep.pdf_sha256,
        pdf_size_bytes=rep.pdf_size_bytes,
        selected_evidence_count=len(rep.selected_evidence_ids or []),
    )


async def download_candidate_report_pdf(
    db: AsyncSession,
    *,
    report_id: UUID,
    candidate_user_id: UUID,
    request_id: str | None = None,
) -> tuple[bytes, str]:
    """Authenticate, verify ownership and integrity, and stream a PUBLISHED PDF."""
    rep = await db.scalar(
        select(CandidateExaminationReport).where(
            CandidateExaminationReport.id == report_id,
            CandidateExaminationReport.candidate_user_id == candidate_user_id,
            CandidateExaminationReport.report_status == "PUBLISHED",
        )
    )
    if rep is None:
        raise AppError(
            code="REPORT_NOT_FOUND",
            message="Published examination report not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    storage = get_evidence_storage()
    try:
        pdf_bytes = storage.get_bytes(rep.pdf_object_key)
    except EvidenceStorageError as exc:
        raise AppError(
            code="REPORT_STORAGE_UNAVAILABLE",
            message="Report file is temporarily unavailable.",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        ) from exc

    if pdf_bytes is None:
        raise AppError(
            code="REPORT_BINARY_MISSING",
            message="Stored report PDF is unavailable.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    if hashlib.sha256(pdf_bytes).hexdigest() != rep.pdf_sha256:
        raise AppError(
            code="REPORT_INTEGRITY_MISMATCH",
            message="Report binary integrity check failed.",
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    db.add(
        AuditEvent(
            actor_user_id=candidate_user_id,
            action="CANDIDATE_REPORT_DOWNLOADED",
            target_type="candidate_examination_report",
            target_id=str(rep.id),
            request_id=request_id,
            metadata_json={"attempt_id": str(rep.attempt_id), "version": rep.report_version},
        )
    )
    await db.commit()
    filename = f"exavya_examination_report_v{rep.report_version}.pdf"
    return pdf_bytes, filename
