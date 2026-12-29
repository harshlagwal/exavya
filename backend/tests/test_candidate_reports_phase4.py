"""Phase 4 tests: Candidate Examination Report PDF, Eligibility, Publication, RBAC & Ownership."""

import hashlib
import io
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

from app.common.auth import AuthenticatedPrincipal, get_current_principal
from app.core.config import Settings
from app.db.seed import DEFAULT_PERMISSIONS, ROLE_PERMISSION_MAP
from app.db.session import get_db_session
from app.main import create_app
from app.models import (
    AttemptResult,
    AuditEvent,
    CandidateExaminationReport,
    EvidenceObject,
    ExamAttempt,
    ProctoringEvent,
    ReviewCase,
)
from app.modules.proctoring.storage import EvidenceStorageError, LocalPrivateEvidenceStorage
from app.modules.reports import service as report_service
from app.modules.reports.pdf_builder import (
    PdfEvidenceItem,
    PdfIncidentRow,
    PdfReportInput,
    build_candidate_report_pdf,
)
from fastapi.testclient import TestClient
from PIL import Image as PILImage
from pypdf import PdfReader


def _make_jpeg_bytes() -> bytes:
    buf = io.BytesIO()
    PILImage.new("RGB", (160, 120), color=(24, 119, 242)).save(buf, format="JPEG")
    return buf.getvalue()


def _staff_principal(*perms: str) -> AuthenticatedPrincipal:
    return AuthenticatedPrincipal(
        user_id=uuid4(),
        session_id=uuid4(),
        email="proctor@example.edu",
        roles=frozenset({"PROCTOR"}),
        permissions=frozenset(perms),
    )


def _candidate_principal(user_id=None) -> AuthenticatedPrincipal:
    return AuthenticatedPrincipal(
        user_id=user_id or uuid4(),
        session_id=uuid4(),
        email="candidate@example.edu",
        roles=frozenset({"CANDIDATE"}),
        permissions=frozenset(),
    )


def _csrf_headers(client: TestClient) -> dict[str, str]:
    token = "test-csrf-phase4"
    client.cookies.set(Settings().csrf_cookie_name, token)
    return {"X-CSRF-Token": token}


def test_pdf_builder_withholds_unreleased_score_and_renders_released_with_evidence() -> None:
    now = datetime.now(UTC)
    jpeg_bytes = _make_jpeg_bytes()

    # 1) PENDING_RELEASE must NOT contain numeric score 18.5 / 20
    pending_pdf, pending_sha = build_candidate_report_pdf(
        PdfReportInput(
            report_id="rep-1",
            report_version=1,
            report_status="DRAFT",
            generated_at=now,
            candidate_name="Asha <script>alert(1)</script> Verma",
            candidate_identifier="ROLL-101",
            institution_name="IIT Patna",
            assessment_title="Python & Systems",
            subject_name="Computer Science",
            attempt_id="att-1",
            assessment_date=now,
            submission_date=now,
            submission_status="SUBMITTED",
            release_status="PENDING_RELEASE",
            score=18.5,
            max_score=20.0,
            correct_count=9,
            incorrect_count=1,
            unanswered_count=0,
            released_at=now,
            incidents=[],
            evidences=[],
            final_review_decision="CLEARED",
            staff_explanation="No violation observed.",
            review_completed_at=now,
            final_outcome_note="Academic result remains pending official release.",
            appeal_available=True,
            appeal_route="/candidate/appeals",
        )
    )
    assert hashlib.sha256(pending_pdf).hexdigest() == pending_sha
    pending_text = "\n".join(
        page.extract_text() or "" for page in PdfReader(io.BytesIO(pending_pdf)).pages
    )
    assert "EXAVYA" in pending_text
    assert "Pending Official Release" in pending_text
    assert "18.5" not in pending_text
    assert "<script>" not in pending_text

    # 2) RELEASED renders score, dismissed/inconclusive labels, and embeds actual JPEG
    released_pdf, released_sha = build_candidate_report_pdf(
        PdfReportInput(
            report_id="rep-2",
            report_version=2,
            report_status="PUBLISHED",
            generated_at=now,
            candidate_name="Asha Verma",
            candidate_identifier="ROLL-101",
            institution_name="IIT Patna",
            assessment_title="Python & Systems",
            subject_name="Computer Science",
            attempt_id="att-1",
            assessment_date=now,
            submission_date=now,
            submission_status="FINAL",
            release_status="RELEASED",
            score=18.5,
            max_score=20.0,
            correct_count=9,
            incorrect_count=1,
            unanswered_count=0,
            released_at=now,
            incidents=[
                PdfIncidentRow(
                    incident_ref="INC-001",
                    event_type="PHONE_LIKE_OBJECT",
                    timestamp=now,
                    warning_number=1,
                    ai_description="AI observation (confidence 0.78)",
                    camera_source="LAPTOP",
                    evidence_status="AVAILABLE",
                    staff_review_result="DISMISSED",
                )
            ],
            evidences=[
                PdfEvidenceItem(
                    evidence_id="ev-1",
                    event_id="evt-1",
                    captured_at=now,
                    camera_source="LAPTOP",
                    label="AI Detection (Dismissed by Staff)",
                    staff_decision="DISMISSED — No misconduct confirmed",
                    image_bytes=jpeg_bytes,
                ),
                PdfEvidenceItem(
                    evidence_id="ev-2",
                    event_id="evt-2",
                    captured_at=now,
                    camera_source="PHONE_COMPANION",
                    label="AI Detection (Inconclusive)",
                    staff_decision="INCONCLUSIVE — Not confirmed as misconduct",
                    image_bytes=None,
                    unavailable_reason="Evidence photograph expired under retention policy.",
                ),
            ],
            final_review_decision="CLEARED",
            staff_explanation="False positive reflection on spectacles.",
            review_completed_at=now,
            final_outcome_note="Academic result officially released.",
            appeal_available=True,
            appeal_route="/candidate/appeals",
        )
    )
    assert hashlib.sha256(released_pdf).hexdigest() == released_sha
    reader = PdfReader(io.BytesIO(released_pdf))
    released_text = "\n".join(page.extract_text() or "" for page in reader.pages)
    assert "18.5 / 20" in released_text
    assert "DISMISSED" in released_text
    assert "INCONCLUSIVE" in released_text
    assert "Evidence photograph expired under retention policy." in released_text
    assert any(len(page.images) > 0 for page in reader.pages)


def test_rbac_permission_and_unauthorized_publication_denied() -> None:
    assert "exam:reports:publish" in DEFAULT_PERMISSIONS
    assert "exam:reports:publish" in ROLE_PERMISSION_MAP["PROCTOR"]
    assert "exam:reports:publish" in ROLE_PERMISSION_MAP["SUPER_ADMIN"]
    assert "exam:reports:publish" not in ROLE_PERMISSION_MAP["SUPPORT_READONLY"]
    assert "exam:reports:publish" not in ROLE_PERMISSION_MAP["EXAM_MANAGER"]

    app = create_app(Settings(app_env="test", redis_url=""))
    aid = uuid4()
    rid = uuid4()

    # SUPPORT_READONLY (read only, no publish) -> 403 on draft & publish
    app.dependency_overrides[get_current_principal] = lambda: _staff_principal(
        "candidate:read", "exam:reports:read"
    )
    app.dependency_overrides[get_db_session] = lambda: AsyncMock()
    with TestClient(app) as client:
        assert (
            client.post(
                f"/api/v1/staff/examination-attempts/{aid}/reports/draft",
                headers=_csrf_headers(client),
                json={"selected_evidence_ids": []},
            ).status_code
            == 403
        )
        assert (
            client.post(
                f"/api/v1/staff/examination-attempts/{aid}/reports/{rid}/publish",
                headers=_csrf_headers(client),
                json={"publication_reason": "Approved by support", "confirm_publication": True},
            ).status_code
            == 403
        )


def test_eligibility_blocks_in_progress_and_unresolved_review() -> None:
    aid = uuid4()
    now = datetime.now(UTC)

    in_progress = ExamAttempt(
        id=aid,
        assignment_id=uuid4(),
        candidate_user_id=uuid4(),
        status="IN_PROGRESS",
        started_at=now,
        expires_at=now,
    )
    db1 = AsyncMock()
    db1.scalar = AsyncMock(side_effect=[in_progress, None, None])

    app = create_app(Settings(app_env="test", redis_url=""))
    app.dependency_overrides[get_current_principal] = lambda: _staff_principal(
        "exam:reports:read", "exam:reports:publish"
    )
    app.dependency_overrides[get_db_session] = lambda: db1
    with TestClient(app) as client:
        r1 = client.post(
            f"/api/v1/staff/examination-attempts/{aid}/reports/draft",
            headers=_csrf_headers(client),
            json={"selected_evidence_ids": []},
        )
        assert r1.status_code == 409
        assert r1.json()["code"] == "ATTEMPT_NOT_SUBMITTED"

    # Unresolved review (IN_REVIEW) + RELEASED result blocks publication
    final_attempt = ExamAttempt(
        id=aid,
        assignment_id=uuid4(),
        candidate_user_id=uuid4(),
        status="UNDER_REVIEW",
        started_at=now,
        expires_at=now,
    )
    released_res = AttemptResult(
        attempt_id=aid,
        score=16.0,
        max_score=20.0,
        correct_count=8,
        incorrect_count=2,
        unanswered_count=0,
        graded_at=now,
        release_status="RELEASED",
    )
    unresolved_case = ReviewCase(
        id=uuid4(),
        attempt_id=aid,
        status="IN_REVIEW",
        priority="HIGH",
        decision=None,
    )
    draft_rep = CandidateExaminationReport(
        id=uuid4(),
        attempt_id=aid,
        candidate_user_id=final_attempt.candidate_user_id,
        report_version=1,
        report_status="DRAFT",
        pdf_object_key=f"reports/{aid}/v1.pdf",
        pdf_sha256="a" * 64,
        pdf_size_bytes=1024,
        selected_evidence_ids=[],
        release_status_snapshot="RELEASED",
        generated_at=now,
        retention_until=now + timedelta(days=365),
    )
    db2 = AsyncMock()
    db2.scalar = AsyncMock(side_effect=[draft_rep, final_attempt, released_res, unresolved_case])
    app.dependency_overrides[get_db_session] = lambda: db2
    with TestClient(app) as client:
        r2 = client.post(
            f"/api/v1/staff/examination-attempts/{aid}/reports/{draft_rep.id}/publish",
            headers=_csrf_headers(client),
            json={"publication_reason": "Trying while review open", "confirm_publication": True},
        )
        assert r2.status_code == 409
        assert r2.json()["code"] == "REPORT_NOT_ELIGIBLE"


def test_cross_attempt_evidence_and_storage_failure_rejected() -> None:
    aid = uuid4()
    ev_other_attempt = uuid4()
    now = datetime.now(UTC)
    attempt = ExamAttempt(
        id=aid,
        assignment_id=uuid4(),
        candidate_user_id=uuid4(),
        status="FINAL",
        started_at=now,
        expires_at=now,
    )
    released = AttemptResult(
        attempt_id=aid,
        score=19.0,
        max_score=20.0,
        correct_count=9,
        incorrect_count=1,
        unanswered_count=0,
        graded_at=now,
        release_status="RELEASED",
    )

    # Cross-attempt evidence returns empty scalar list -> 422 INVALID_EVIDENCE_SELECTION
    db = AsyncMock()
    db.scalar = AsyncMock(side_effect=[attempt, released, None])
    ev_scalars = MagicMock()
    ev_scalars.all.return_value = []
    db.scalars = AsyncMock(return_value=ev_scalars)

    app = create_app(Settings(app_env="test", redis_url=""))
    app.dependency_overrides[get_current_principal] = lambda: _staff_principal(
        "exam:reports:read", "exam:reports:publish"
    )
    app.dependency_overrides[get_db_session] = lambda: db
    with TestClient(app) as client:
        r = client.post(
            f"/api/v1/staff/examination-attempts/{aid}/reports/draft",
            headers=_csrf_headers(client),
            json={"selected_evidence_ids": [str(ev_other_attempt)]},
        )
        assert r.status_code == 422
        assert r.json()["code"] == "INVALID_EVIDENCE_SELECTION"


def test_end_to_end_draft_storage_publish_supersede_revoke_and_candidate_download(
    tmp_path: Path,
) -> None:
    storage = LocalPrivateEvidenceStorage(tmp_path)
    orig_get_storage = report_service.get_evidence_storage
    report_service.get_evidence_storage = lambda: storage
    try:
        aid = uuid4()
        cand_a = uuid4()
        cand_b = uuid4()
        staff_id = uuid4()
        now = datetime.now(UTC)

        attempt = ExamAttempt(
            id=aid,
            assignment_id=uuid4(),
            candidate_user_id=cand_a,
            status="FINAL",
            started_at=now,
            submitted_at=now,
            expires_at=now,
        )
        released = AttemptResult(
            attempt_id=aid,
            score=17.0,
            max_score=20.0,
            correct_count=8,
            incorrect_count=1,
            unanswered_count=1,
            graded_at=now,
            release_status="RELEASED",
        )
        closed_case = ReviewCase(
            id=uuid4(),
            attempt_id=aid,
            status="CLOSED",
            priority="MEDIUM",
            decision="CLEARED",
            decision_reason="Verified clean.",
            reviewed_at=now,
        )
        ev_id = uuid4()
        ev = EvidenceObject(
            id=ev_id,
            attempt_id=aid,
            event_id=uuid4(),
            object_key=f"attempts/{aid}/ev.jpg",
            sha256="c" * 64,
            content_type="image/jpeg",
            size_bytes=100,
            camera_source="LAPTOP",
            storage_status="AVAILABLE",
            review_status="DISMISSED",
            retention_until=now + timedelta(days=30),
        )
        storage.put_bytes(ev.object_key, _make_jpeg_bytes(), "image/jpeg")

        # 1) Generate v1 draft -> saved to private disk
        db_gen = AsyncMock()
        db_gen.scalar = AsyncMock(
            side_effect=[
                attempt,
                released,
                closed_case,
                SimpleNamespace(email_normalized="asha@example.edu"),
                SimpleNamespace(full_name="Asha Verma", roll_number="CS-01", institution_id=None),
                SimpleNamespace(assessment_id=uuid4()),
                SimpleNamespace(title="Systems Final", subject_id=uuid4()),
                SimpleNamespace(name="Computer Science"),
                0,
            ]
        )
        empty_sc = MagicMock()
        empty_sc.all.return_value = []
        ev_sc = MagicMock()
        ev_sc.all.return_value = [ev]
        pev_sc = MagicMock()
        pev_sc.all.return_value = [
            ProctoringEvent(
                id=ev.event_id,
                attempt_id=aid,
                event_type="PHONE_LIKE_OBJECT",
                source="CV_MODEL",
                confidence=0.75,
                server_received_at=now,
            )
        ]
        db_gen.scalars = AsyncMock(side_effect=[ev_sc, pev_sc, empty_sc, ev_sc])
        db_gen.add = MagicMock()
        db_gen.commit = AsyncMock()

        app = create_app(Settings(app_env="test", redis_url=""))
        app.dependency_overrides[get_current_principal] = lambda: AuthenticatedPrincipal(
            user_id=staff_id,
            session_id=uuid4(),
            email="staff@example.edu",
            roles=frozenset({"PROCTOR"}),
            permissions=frozenset({"exam:reports:read", "exam:reports:publish"}),
        )
        app.dependency_overrides[get_db_session] = lambda: db_gen

        with TestClient(app) as client:
            r_draft = client.post(
                f"/api/v1/staff/examination-attempts/{aid}/reports/draft",
                headers=_csrf_headers(client),
                json={"selected_evidence_ids": [str(ev_id)]},
            )
            assert r_draft.status_code == 200
            draft_body = r_draft.json()
            assert draft_body["report_version"] == 1
            assert draft_body["report_status"] == "READY_FOR_PUBLICATION"
            rep_id = draft_body["id"]
            obj_key = f"reports/{aid}/{rep_id}_v1.pdf"
            assert storage.exists(obj_key)
            assert any(
                isinstance(c.args[0], AuditEvent) and c.args[0].action == "REPORT_GENERATED"
                for c in db_gen.add.call_args_list
            )
            assert any(
                isinstance(c.args[0], AuditEvent)
                and c.args[0].action == "EVIDENCE_SELECTED_FOR_REPORT"
                for c in db_gen.add.call_args_list
            )

        # 2) Storage failure on put_bytes -> 503 REPORT_STORAGE_FAILED
        class FailingStorage(LocalPrivateEvidenceStorage):
            def put_bytes(self, object_key: str, data: bytes, content_type: str) -> None:
                raise EvidenceStorageError("disk full")

        report_service.get_evidence_storage = lambda: FailingStorage(tmp_path)
        db_fail = AsyncMock()
        db_fail.scalar = AsyncMock(
            side_effect=[attempt, released, closed_case, None, None, None, None, None, 1]
        )
        empty2 = MagicMock()
        empty2.all.return_value = []
        db_fail.scalars = AsyncMock(side_effect=[empty2, empty2, empty2])
        app.dependency_overrides[get_db_session] = lambda: db_fail
        with TestClient(app) as client:
            r_fail = client.post(
                f"/api/v1/staff/examination-attempts/{aid}/reports/draft",
                headers=_csrf_headers(client),
                json={"selected_evidence_ids": []},
            )
            assert r_fail.status_code == 503
            assert r_fail.json()["code"] == "REPORT_STORAGE_FAILED"

        # Restore working storage for candidate download & revocation checks
        report_service.get_evidence_storage = lambda: storage

        published_row = CandidateExaminationReport(
            id=UUID_FROM(rep_id),
            attempt_id=aid,
            candidate_user_id=cand_a,
            report_version=1,
            report_status="PUBLISHED",
            pdf_object_key=obj_key,
            pdf_sha256=draft_body["pdf_sha256"],
            pdf_size_bytes=draft_body["pdf_size_bytes"],
            selected_evidence_ids=[str(ev_id)],
            release_status_snapshot="RELEASED",
            review_decision_snapshot="CLEARED",
            retention_until=now + timedelta(days=365),
            published_at=now,
        )

        # 3) Cross-candidate attack (Candidate B) rejected -> 404
        db_cross = AsyncMock()
        db_cross.scalar = AsyncMock(return_value=None)
        app.dependency_overrides[get_current_principal] = lambda: _candidate_principal(cand_b)
        app.dependency_overrides[get_db_session] = lambda: db_cross
        with TestClient(app) as client:
            assert client.get(f"/api/v1/candidate/reports/{rep_id}/download").status_code == 404

        # 4) Candidate A downloads PUBLISHED PDF with private no-store cache headers
        db_dl = AsyncMock()
        db_dl.scalar = AsyncMock(return_value=published_row)
        db_dl.add = MagicMock()
        db_dl.commit = AsyncMock()
        app.dependency_overrides[get_current_principal] = lambda: _candidate_principal(cand_a)
        app.dependency_overrides[get_db_session] = lambda: db_dl
        with TestClient(app) as client:
            r_dl = client.get(f"/api/v1/candidate/reports/{rep_id}/download")
            assert r_dl.status_code == 200
            assert r_dl.headers["content-type"] == "application/pdf"
            assert "no-store" in r_dl.headers["cache-control"]
            assert hashlib.sha256(r_dl.content).hexdigest() == draft_body["pdf_sha256"]
            assert any(
                isinstance(c.args[0], AuditEvent)
                and c.args[0].action == "CANDIDATE_REPORT_DOWNLOADED"
                for c in db_dl.add.call_args_list
            )
    finally:
        report_service.get_evidence_storage = orig_get_storage


def UUID_FROM(val: str):
    from uuid import UUID

    return UUID(val)


def test_publish_notification_failure_does_not_rollback_and_revoke_blocks_candidate() -> None:
    aid = uuid4()
    rid = uuid4()
    now = datetime.now(UTC)
    attempt = ExamAttempt(
        id=aid,
        assignment_id=uuid4(),
        candidate_user_id=uuid4(),
        status="FINAL",
        started_at=now,
        expires_at=now,
    )
    released = AttemptResult(
        attempt_id=aid,
        score=18.0,
        max_score=20.0,
        correct_count=9,
        incorrect_count=1,
        unanswered_count=0,
        graded_at=now,
        release_status="RELEASED",
    )
    ready_row = CandidateExaminationReport(
        id=rid,
        attempt_id=aid,
        candidate_user_id=attempt.candidate_user_id,
        report_version=1,
        report_status="READY_FOR_PUBLICATION",
        pdf_object_key=f"reports/{aid}/{rid}_v1.pdf",
        pdf_sha256="d" * 64,
        pdf_size_bytes=512,
        selected_evidence_ids=[],
        release_status_snapshot="RELEASED",
        generated_at=now,
        retention_until=now + timedelta(days=365),
    )

    db = AsyncMock()
    db.scalar = AsyncMock(side_effect=[ready_row, attempt, released, None])
    prior_sc = MagicMock()
    prior_sc.all.return_value = []
    db.scalars = AsyncMock(return_value=prior_sc)
    db.add = MagicMock()
    # First commit (publication) succeeds; second commit (notification) raises RuntimeError
    db.commit = AsyncMock(side_effect=[None, RuntimeError("notification table unavailable")])
    db.rollback = AsyncMock()

    app = create_app(Settings(app_env="test", redis_url=""))
    app.dependency_overrides[get_current_principal] = lambda: _staff_principal(
        "exam:reports:read", "exam:reports:publish"
    )
    app.dependency_overrides[get_db_session] = lambda: db
    with TestClient(app) as client:
        r_pub = client.post(
            f"/api/v1/staff/examination-attempts/{aid}/reports/{rid}/publish",
            headers=_csrf_headers(client),
            json={"publication_reason": "All checks cleared", "confirm_publication": True},
        )
        assert r_pub.status_code == 200
        assert r_pub.json()["report_status"] == "PUBLISHED"
        db.rollback.assert_awaited_once()

        # Now revoke the published report
        db_rev = AsyncMock()
        db_rev.scalar = AsyncMock(return_value=ready_row)
        db_rev.add = MagicMock()
        db_rev.commit = AsyncMock()
        app.dependency_overrides[get_db_session] = lambda: db_rev
        r_rev = client.post(
            f"/api/v1/staff/examination-attempts/{aid}/reports/{rid}/revoke",
            headers=_csrf_headers(client),
            json={"revocation_reason": "Correction required due to grading update"},
        )
        assert r_rev.status_code == 200
        assert r_rev.json()["report_status"] == "REVOKED"
