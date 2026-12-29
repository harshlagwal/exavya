"""Phase 5 tests: Candidate Appeals, Staff Appeal Queue, Dossier, Lifecycle & RBAC."""

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import UUID, uuid4

from app.common.auth import AuthenticatedPrincipal, get_current_principal
from app.core.config import Settings
from app.db.seed import DEFAULT_PERMISSIONS, ROLE_PERMISSION_MAP
from app.db.session import get_db_session
from app.main import create_app
from app.models import (
    AttemptResult,
    AuditEvent,
    CandidateAppeal,
    CandidateExaminationReport,
    ExamAttempt,
    ReviewCase,
)
from fastapi.testclient import TestClient


def _candidate_principal(user_id: UUID | None = None) -> AuthenticatedPrincipal:
    return AuthenticatedPrincipal(
        user_id=user_id or uuid4(),
        session_id=uuid4(),
        email="cand@example.edu",
        roles=frozenset({"CANDIDATE"}),
        permissions=frozenset(),
    )


def _staff_principal(*perms: str, user_id: UUID | None = None) -> AuthenticatedPrincipal:
    return AuthenticatedPrincipal(
        user_id=user_id or uuid4(),
        session_id=uuid4(),
        email="staff@example.edu",
        roles=frozenset({"PROCTOR"}),
        permissions=frozenset(perms),
    )


def _csrf_headers(client: TestClient) -> dict[str, str]:
    token = "test-csrf-phase5"
    client.cookies.set(Settings().csrf_cookie_name, token)
    return {"X-CSRF-Token": token}


def test_appeals_permission_registry_and_separation() -> None:
    assert "exam:appeals:review" in DEFAULT_PERMISSIONS
    assert "exam:appeals:review" in ROLE_PERMISSION_MAP["PROCTOR"]
    assert "exam:appeals:review" in ROLE_PERMISSION_MAP["SUPER_ADMIN"]
    assert "exam:appeals:review" not in ROLE_PERMISSION_MAP["SUPPORT_READONLY"]
    assert "exam:appeals:review" not in ROLE_PERMISSION_MAP["EXAM_MANAGER"]


def test_candidate_appeal_submission_validation_ownership_and_duplicates() -> None:
    cand_a = uuid4()
    cand_b = uuid4()
    aid = uuid4()
    rid = uuid4()
    now = datetime.now(UTC)

    published_report = CandidateExaminationReport(
        id=rid,
        attempt_id=aid,
        candidate_user_id=cand_a,
        report_version=1,
        report_status="PUBLISHED",
        pdf_object_key=f"reports/{aid}/{rid}_v1.pdf",
        pdf_sha256="a" * 64,
        pdf_size_bytes=1024,
        selected_evidence_ids=[],
        release_status_snapshot="RELEASED",
        generated_at=now,
        published_at=now,
        retention_until=now + timedelta(days=365),
    )

    app = create_app(Settings(app_env="test", redis_url=""))

    # 1) Candidate A submits appeal against own PUBLISHED report -> 201 SUBMITTED
    db1 = AsyncMock()
    db1.scalar = AsyncMock(
        side_effect=[
            None,  # idempotency check
            published_report,
            None,  # active appeal check
            SimpleNamespace(title="Systems Exam"),
        ]
    )
    db1.flush = AsyncMock()
    db1.add = MagicMock()
    # Second commit (notification) fails -> must NOT roll back appeal!
    db1.commit = AsyncMock(side_effect=[None, RuntimeError("notification error")])
    db1.rollback = AsyncMock()

    app.dependency_overrides[get_current_principal] = lambda: _candidate_principal(cand_a)
    app.dependency_overrides[get_db_session] = lambda: db1
    with TestClient(app) as client:
        r1 = client.post(
            "/api/v1/candidate/appeals",
            headers=_csrf_headers(client),
            json={
                "report_id": str(rid),
                "appeal_category": "INCORRECT_PROCTORING_DETECTION",
                "reason": "The reflection on my glasses was mistaken for a mobile device.",
                "incident_references": ["INC-001"],
                "idempotency_key": "idem-appeal-1",
            },
        )
        assert r1.status_code == 201
        body1 = r1.json()
        assert body1["status"] == "SUBMITTED"
        assert body1["appeal_category"] == "INCORRECT_PROCTORING_DETECTION"
        assert len(body1["status_history"]) == 1
        assert any(
            isinstance(c.args[0], AuditEvent) and c.args[0].action == "APPEAL_SUBMITTED"
            for c in db1.add.call_args_list
        )
        db1.rollback.assert_awaited_once()

    # 2) Candidate B cannot appeal Candidate A's report -> 404
    db_cross = AsyncMock()
    db_cross.scalar = AsyncMock(return_value=None)
    app.dependency_overrides[get_current_principal] = lambda: _candidate_principal(cand_b)
    app.dependency_overrides[get_db_session] = lambda: db_cross
    with TestClient(app) as client:
        r_cross = client.post(
            "/api/v1/candidate/appeals",
            headers=_csrf_headers(client),
            json={
                "report_id": str(rid),
                "appeal_category": "OTHER",
                "reason": "Trying to appeal another candidate report.",
            },
        )
        assert r_cross.status_code == 404

    # 3) Revoked / Draft report cannot be appealed -> 409 REPORT_NOT_APPEALABLE
    revoked_report = CandidateExaminationReport(
        id=rid,
        attempt_id=aid,
        candidate_user_id=cand_a,
        report_version=1,
        report_status="REVOKED",
        pdf_object_key=f"reports/{aid}/{rid}_v1.pdf",
        pdf_sha256="a" * 64,
        pdf_size_bytes=1024,
        selected_evidence_ids=[],
        generated_at=now,
        retention_until=now + timedelta(days=365),
    )
    db_rev = AsyncMock()
    db_rev.scalar = AsyncMock(return_value=revoked_report)
    app.dependency_overrides[get_current_principal] = lambda: _candidate_principal(cand_a)
    app.dependency_overrides[get_db_session] = lambda: db_rev
    with TestClient(app) as client:
        r_rev = client.post(
            "/api/v1/candidate/appeals",
            headers=_csrf_headers(client),
            json={
                "report_id": str(rid),
                "appeal_category": "OTHER",
                "reason": "Appealing a revoked report should fail.",
            },
        )
        assert r_rev.status_code == 409
        assert r_rev.json()["code"] == "REPORT_NOT_APPEALABLE"

    # 4) Duplicate active appeal -> 409 ACTIVE_APPEAL_EXISTS
    existing_active = CandidateAppeal(
        id=uuid4(),
        attempt_id=aid,
        candidate_user_id=cand_a,
        report_id=rid,
        reason="Active appeal",
        status="SUBMITTED",
    )
    db_dup = AsyncMock()
    db_dup.scalar = AsyncMock(side_effect=[published_report, existing_active])
    app.dependency_overrides[get_db_session] = lambda: db_dup
    with TestClient(app) as client:
        r_dup = client.post(
            "/api/v1/candidate/appeals",
            headers=_csrf_headers(client),
            json={
                "report_id": str(rid),
                "appeal_category": "OTHER",
                "reason": "Duplicate appeal without idempotency key.",
            },
        )
        assert r_dup.status_code == 409
        assert r_dup.json()["code"] == "ACTIVE_APPEAL_EXISTS"


def test_staff_appeal_lifecycle_info_request_resolution_and_review_preservation() -> None:
    cand_id = uuid4()
    staff_id = uuid4()
    aid = uuid4()
    rid = uuid4()
    ap_id = uuid4()
    now = datetime.now(UTC)

    appeal = CandidateAppeal(
        id=ap_id,
        attempt_id=aid,
        candidate_user_id=cand_id,
        report_id=rid,
        report_version=1,
        appeal_category="INCORRECT_PROCTORING_DETECTION",
        reason="Laptop screen glare triggered a false phone alert.",
        incident_references=["INC-001"],
        status="SUBMITTED",
        status_history=[],
        created_at=now,
    )
    original_review = ReviewCase(
        id=uuid4(),
        attempt_id=aid,
        status="CLOSED",
        priority="HIGH",
        decision="CONFIRMED_VIOLATION",
        decision_reason="Initial proctor confirmed violation.",
        reviewed_at=now,
    )
    attempt_result = AttemptResult(
        attempt_id=aid,
        score=14.0,
        max_score=20.0,
        correct_count=7,
        incorrect_count=3,
        unanswered_count=0,
        graded_at=now,
        release_status="RELEASED",
    )

    app = create_app(Settings(app_env="test", redis_url=""))

    # 1) SUPPORT_READONLY (exam:reports:read only) denied on open-review/decide -> 403
    app.dependency_overrides[get_current_principal] = lambda: _staff_principal("exam:reports:read")
    app.dependency_overrides[get_db_session] = lambda: AsyncMock()
    with TestClient(app) as client:
        assert (
            client.post(
                f"/api/v1/staff/appeals/{ap_id}/open-review",
                headers=_csrf_headers(client),
            ).status_code
            == 403
        )

    # 2) Reviewer opens appeal -> UNDER_REVIEW
    app.dependency_overrides[get_current_principal] = lambda: _staff_principal(
        "exam:reports:read", "exam:appeals:review", "proctoring:review", user_id=staff_id
    )
    db_open = AsyncMock()
    db_open.scalar = AsyncMock(side_effect=[appeal, SimpleNamespace(title="Systems Exam")])
    db_open.add = MagicMock()
    db_open.commit = AsyncMock()
    app.dependency_overrides[get_db_session] = lambda: db_open
    with TestClient(app) as client:
        r_open = client.post(
            f"/api/v1/staff/appeals/{ap_id}/open-review",
            headers=_csrf_headers(client),
        )
        assert r_open.status_code == 200
        assert r_open.json()["status"] == "UNDER_REVIEW"

    # 3) Reviewer requests more info -> REQUEST_MORE_INFORMATION
    db_req = AsyncMock()
    db_req.scalar = AsyncMock(side_effect=[appeal, SimpleNamespace(title="Systems Exam")])
    db_req.add = MagicMock()
    db_req.commit = AsyncMock()
    app.dependency_overrides[get_db_session] = lambda: db_req
    with TestClient(app) as client:
        r_req = client.post(
            f"/api/v1/staff/appeals/{ap_id}/request-info",
            headers=_csrf_headers(client),
            json={"prompt": "Please clarify lighting angle during question 4."},
        )
        assert r_req.status_code == 200
        assert r_req.json()["status"] == "REQUEST_MORE_INFORMATION"

    # 4) Candidate provides info -> returns to UNDER_REVIEW
    db_prov = AsyncMock()
    db_prov.scalar = AsyncMock(side_effect=[appeal, SimpleNamespace(title="Systems Exam")])
    db_prov.add = MagicMock()
    db_prov.commit = AsyncMock()
    app.dependency_overrides[get_current_principal] = lambda: _candidate_principal(cand_id)
    app.dependency_overrides[get_db_session] = lambda: db_prov
    with TestClient(app) as client:
        r_prov = client.post(
            f"/api/v1/candidate/appeals/{ap_id}/provide-info",
            headers=_csrf_headers(client),
            json={"additional_info": "Desk lamp was positioned behind my monitor."},
        )
        assert r_prov.status_code == 200
        assert r_prov.json()["status"] == "UNDER_REVIEW"

    # 5) Staff decides OVERTURNED without modifying AttemptResult.score or ReviewCase.decision
    db_dec = AsyncMock()
    db_dec.scalar = AsyncMock(side_effect=[appeal, SimpleNamespace(title="Systems Exam")])
    db_dec.add = MagicMock()
    db_dec.commit = AsyncMock()
    app.dependency_overrides[get_current_principal] = lambda: _staff_principal(
        "exam:reports:read", "exam:appeals:review", user_id=staff_id
    )
    app.dependency_overrides[get_db_session] = lambda: db_dec
    with TestClient(app) as client:
        r_dec = client.post(
            f"/api/v1/staff/appeals/{ap_id}/decide",
            headers=_csrf_headers(client),
            json={
                "decision": "OVERTURNED",
                "decision_explanation": "Re-examination confirms glare, not a mobile device.",
                "confirm_decision": True,
            },
        )
        assert r_dec.status_code == 200
        dec_body = r_dec.json()
        assert dec_body["status"] == "RESOLVED"
        assert dec_body["decision"] == "OVERTURNED"
        # Original ReviewCase and AttemptResult remain preserved!
        assert original_review.decision == "CONFIRMED_VIOLATION"
        assert attempt_result.score == 14.0
        assert attempt_result.release_status == "RELEASED"
        assert any(
            isinstance(c.args[0], AuditEvent) and c.args[0].action == "APPEAL_DECIDED"
            for c in db_dec.add.call_args_list
        )
        # Re-deciding RESOLVED appeal is blocked -> 409
        db_dec.scalar = AsyncMock(return_value=appeal)
        r_re = client.post(
            f"/api/v1/staff/appeals/{ap_id}/decide",
            headers=_csrf_headers(client),
            json={
                "decision": "UPHELD",
                "decision_explanation": "Trying to overwrite resolved appeal.",
                "confirm_decision": True,
            },
        )
        assert r_re.status_code == 409
        assert r_re.json()["code"] == "APPEAL_ALREADY_RESOLVED"


def test_staff_appeal_queue_and_dossier_endpoints() -> None:
    ap_id = uuid4()
    aid = uuid4()
    now = datetime.now(UTC)
    appeal = CandidateAppeal(
        id=ap_id,
        attempt_id=aid,
        candidate_user_id=uuid4(),
        report_id=uuid4(),
        report_version=1,
        appeal_category="TECHNICAL_ISSUE",
        reason="Camera disconnected briefly during exam.",
        status="SUBMITTED",
        status_history=[],
        created_at=now,
    )

    db_q = AsyncMock()
    db_q.scalar = AsyncMock(side_effect=[1, 1, 0, 0, 0, 0, 1])
    exec_res = MagicMock()
    exec_res.all.return_value = [
        (
            appeal,
            SimpleNamespace(email_normalized="asha@example.edu"),
            SimpleNamespace(full_name="Asha Verma"),
            SimpleNamespace(title="Systems Final"),
        )
    ]
    db_q.execute = AsyncMock(return_value=exec_res)

    app = create_app(Settings(app_env="test", redis_url=""))
    app.dependency_overrides[get_current_principal] = lambda: _staff_principal("exam:reports:read")
    app.dependency_overrides[get_db_session] = lambda: db_q
    with TestClient(app) as client:
        r_list = client.get("/api/v1/staff/appeals")
        assert r_list.status_code == 200
        assert r_list.json()["summary"]["total_appeals"] == 1
        assert r_list.json()["items"][0]["candidate_name"] == "Asha Verma"

    # Dossier endpoint
    db_dos = AsyncMock()
    db_dos.scalar = AsyncMock(
        side_effect=[
            appeal,
            ExamAttempt(
                id=aid,
                assignment_id=uuid4(),
                candidate_user_id=appeal.candidate_user_id,
                status="FINAL",
                started_at=now,
                expires_at=now,
            ),
            SimpleNamespace(email_normalized="asha@example.edu"),
            SimpleNamespace(full_name="Asha Verma"),
            SimpleNamespace(assessment_id=uuid4()),
            SimpleNamespace(title="Systems Final", subject_id=uuid4()),
            SimpleNamespace(name="Computer Science"),
            None,
            None,
            None,
        ]
    )
    empty_items: list[object] = []
    empty_sc = MagicMock()
    empty_sc.all.return_value = empty_items
    db_dos.scalars = AsyncMock(side_effect=[empty_sc, empty_sc])
    app.dependency_overrides[get_db_session] = lambda: db_dos
    with TestClient(app) as client:
        r_dos = client.get(f"/api/v1/staff/appeals/{ap_id}")
        assert r_dos.status_code == 200
        assert r_dos.json()["assessment_title"] == "Systems Final"
