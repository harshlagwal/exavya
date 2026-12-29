"""Phase 3.2 security remediation tests: pre-release scores, review, reopen, RBAC."""

from datetime import UTC, datetime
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
    EvidenceObject,
    ExamAttempt,
    ReviewCase,
)
from fastapi.testclient import TestClient


def _candidate_principal(user_id=None) -> AuthenticatedPrincipal:
    return AuthenticatedPrincipal(
        user_id=user_id or uuid4(),
        session_id=uuid4(),
        email="candidate@example.edu",
        roles=frozenset({"CANDIDATE"}),
        permissions=frozenset(),
    )


def _staff_principal(*perms: str, roles: tuple[str, ...] = ("PROCTOR",)) -> AuthenticatedPrincipal:
    return AuthenticatedPrincipal(
        user_id=uuid4(),
        session_id=uuid4(),
        email="staff@example.edu",
        roles=frozenset(roles),
        permissions=frozenset(perms),
    )


def _csrf_headers(client: TestClient) -> dict[str, str]:
    token = "test-csrf-token-phase3-2"
    client.cookies.set(Settings().csrf_cookie_name, token)
    return {"X-CSRF-Token": token}


def test_submit_attempt_withholds_unreleased_scores_when_pending_release() -> None:
    uid = uuid4()
    aid = uuid4()
    now = datetime.now(UTC)

    attempt = ExamAttempt(
        id=aid,
        assignment_id=uuid4(),
        candidate_user_id=uid,
        status="IN_PROGRESS",
        started_at=now,
        expires_at=now,
    )
    pending_result = AttemptResult(
        attempt_id=aid,
        score=18.0,
        max_score=20.0,
        correct_count=9,
        incorrect_count=1,
        unanswered_count=0,
        graded_at=now,
        release_status="PENDING_RELEASE",
    )

    db = AsyncMock()
    db.scalar = AsyncMock(side_effect=[attempt, pending_result])
    db.commit = AsyncMock()

    app = create_app(Settings(app_env="test", redis_url=""))
    app.dependency_overrides[get_current_principal] = lambda: _candidate_principal(uid)
    app.dependency_overrides[get_db_session] = lambda: db

    with TestClient(app) as client:
        resp = client.post(
            f"/api/v1/attempts/{aid}/submit",
            headers=_csrf_headers(client),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["attempt_id"] == str(aid)
        assert body["status"] == "IN_PROGRESS"
        assert body["release_status"] == "PENDING_RELEASE"
        assert body["result_available"] is False
        assert "official release" in body["message"].lower()
        assert body["score"] is None
        assert body["max_score"] is None
        assert body["correct_count"] is None
        assert body["incorrect_count"] is None
        assert body["unanswered_count"] is None
        assert body["graded_at"] is None


def test_submit_attempt_returns_scores_when_released() -> None:
    uid = uuid4()
    aid = uuid4()
    now = datetime.now(UTC)

    attempt = ExamAttempt(
        id=aid,
        assignment_id=uuid4(),
        candidate_user_id=uid,
        status="IN_PROGRESS",
        started_at=now,
        expires_at=now,
    )
    released_result = AttemptResult(
        attempt_id=aid,
        score=18.0,
        max_score=20.0,
        correct_count=9,
        incorrect_count=1,
        unanswered_count=0,
        graded_at=now,
        release_status="RELEASED",
    )

    db = AsyncMock()
    db.scalar = AsyncMock(side_effect=[attempt, released_result])
    db.commit = AsyncMock()

    app = create_app(Settings(app_env="test", redis_url=""))
    app.dependency_overrides[get_current_principal] = lambda: _candidate_principal(uid)
    app.dependency_overrides[get_db_session] = lambda: db

    with TestClient(app) as client:
        resp = client.post(
            f"/api/v1/attempts/{aid}/submit",
            headers=_csrf_headers(client),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["result_available"] is True
        assert body["release_status"] == "RELEASED"
        assert body["score"] == 18.0
        assert body["max_score"] == 20.0
        assert body["correct_count"] == 9
        assert body["incorrect_count"] == 1
        assert body["unanswered_count"] == 0
        assert body["graded_at"] is not None


def test_get_attempt_result_rejects_pending_release() -> None:
    uid = uuid4()
    aid = uuid4()
    now = datetime.now(UTC)
    attempt = ExamAttempt(
        id=aid,
        assignment_id=uuid4(),
        candidate_user_id=uid,
        status="SUBMITTED",
        started_at=now,
        expires_at=now,
    )
    pending_result = AttemptResult(
        attempt_id=aid,
        score=15.0,
        max_score=20.0,
        correct_count=7,
        incorrect_count=2,
        unanswered_count=1,
        graded_at=now,
        release_status="PENDING_RELEASE",
    )

    db = AsyncMock()
    db.scalar = AsyncMock(side_effect=[attempt, pending_result])

    app = create_app(Settings(app_env="test", redis_url=""))
    app.dependency_overrides[get_current_principal] = lambda: _candidate_principal(uid)
    app.dependency_overrides[get_db_session] = lambda: db

    with TestClient(app) as client:
        resp = client.get(f"/api/v1/attempts/{aid}/result")
        assert resp.status_code == 403
        assert resp.json()["code"] == "RESULT_NOT_RELEASED"


def test_closed_review_case_cannot_be_redecided_without_reopen() -> None:
    cid = uuid4()
    aid = uuid4()
    now = datetime.now(UTC)
    closed_case = ReviewCase(
        id=cid,
        attempt_id=aid,
        status="CLOSED",
        priority="HIGH",
        decision="CLEARED",
        decision_reason="Initial review cleared.",
        reviewed_at=now,
        created_at=now,
    )
    attempt = ExamAttempt(
        id=aid,
        assignment_id=uuid4(),
        candidate_user_id=uuid4(),
        status="FINAL",
        started_at=now,
        expires_at=now,
    )

    app = create_app(Settings(app_env="test", redis_url=""))
    app.dependency_overrides[get_current_principal] = lambda: _staff_principal(
        "proctoring:review", "exam:reports:read"
    )

    # 1) /staff/reviews/{case_id}/decide rejects CLOSED -> 409
    db1 = AsyncMock()
    db1.scalar = AsyncMock(return_value=closed_case)
    app.dependency_overrides[get_db_session] = lambda: db1
    with TestClient(app) as client:
        r1 = client.post(
            f"/api/v1/staff/reviews/{cid}/decide",
            headers=_csrf_headers(client),
            json={"action": "CONFIRMED", "decision_reason": "Attempting overwrite on closed case"},
        )
        assert r1.status_code == 409
        assert r1.json()["code"] == "REVIEW_CASE_CLOSED"

    # 2) /staff/examination-attempts/{attempt_id}/review also rejects CLOSED -> 409
    db2 = AsyncMock()
    db2.scalar = AsyncMock(side_effect=[attempt, closed_case])
    app.dependency_overrides[get_db_session] = lambda: db2
    with TestClient(app) as client:
        r2 = client.post(
            f"/api/v1/staff/examination-attempts/{aid}/review",
            headers=_csrf_headers(client),
            json={"action": "CONFIRMED", "decision_reason": "Attempting overwrite via dossier"},
        )
        assert r2.status_code == 409
        assert r2.json()["code"] == "REVIEW_CASE_CLOSED"

    # 3) Reopen transitions CLOSED -> IN_REVIEW, preserves prior decision, logs AuditEvent
    db3 = AsyncMock()
    db3.scalar = AsyncMock(return_value=closed_case)
    db3.add = MagicMock()
    db3.commit = AsyncMock()
    app.dependency_overrides[get_db_session] = lambda: db3
    with TestClient(app) as client:
        r3 = client.post(
            f"/api/v1/staff/reviews/{cid}/reopen",
            headers=_csrf_headers(client),
            json={"reason": "New evidence uploaded by proctor supervisor"},
        )
        assert r3.status_code == 200
        body3 = r3.json()
        assert body3["status"] == "IN_REVIEW"
        assert body3["decision"] == "CLEARED"
        assert any(
            isinstance(c.args[0], AuditEvent) and c.args[0].action == "REVIEW_CASE_REOPENED"
            for c in db3.add.call_args_list
        )

    # 4) After reopen, new decision succeeds and preserves evidence integrity
    ev = EvidenceObject(
        id=uuid4(),
        attempt_id=aid,
        object_key="attempts/a/e/1.jpg",
        sha256="b" * 64,
        content_type="image/jpeg",
        size_bytes=256,
        retention_until=now,
    )
    db4 = AsyncMock()
    db4.scalar = AsyncMock(side_effect=[closed_case, attempt])
    ev_scalars = MagicMock()
    ev_scalars.all.return_value = [ev]
    db4.scalars = AsyncMock(return_value=ev_scalars)
    db4.add = MagicMock()
    db4.commit = AsyncMock()
    app.dependency_overrides[get_db_session] = lambda: db4
    with TestClient(app) as client:
        r4 = client.post(
            f"/api/v1/staff/reviews/{cid}/decide",
            headers=_csrf_headers(client),
            json={"action": "DISMISSED", "decision_reason": "Verified reflection after reopen"},
        )
        assert r4.status_code == 200
        assert r4.json()["status"] == "CLOSED"
        assert r4.json()["decision"] == "CLEARED"
        assert ev.review_status == "DISMISSED"
        assert ev.object_key == "attempts/a/e/1.jpg"
        assert ev.sha256 == "b" * 64


def test_least_privilege_exam_reports_read_rbac() -> None:
    assert "exam:reports:read" in DEFAULT_PERMISSIONS
    assert "exam:reports:read" in ROLE_PERMISSION_MAP["PROCTOR"]
    assert "exam:reports:read" in ROLE_PERMISSION_MAP["SUPPORT_READONLY"]
    assert "exam:reports:read" in ROLE_PERMISSION_MAP["SUPER_ADMIN"]
    assert "exam:reports:read" not in ROLE_PERMISSION_MAP["EXAM_MANAGER"]

    app = create_app(Settings(app_env="test", redis_url=""))
    aid = uuid4()
    cid = uuid4()

    # EXAM_MANAGER (exam:manage only, no exam:reports:read) -> 403 on dossier & list
    app.dependency_overrides[get_current_principal] = lambda: _staff_principal(
        "exam:manage", roles=("EXAM_MANAGER",)
    )
    app.dependency_overrides[get_db_session] = lambda: AsyncMock()
    with TestClient(app) as client:
        assert client.get("/api/v1/staff/examination-attempts").status_code == 403
        assert client.get(f"/api/v1/staff/examination-attempts/{aid}/dossier").status_code == 403

    # SUPPORT_READONLY (exam:reports:read only) -> 200 on list, 403 on review actions
    db = AsyncMock()
    db.scalar = AsyncMock(side_effect=[0, 0, 0, 0, 0, 0, 0])
    exec_res = MagicMock()
    exec_res.all.return_value = []
    db.execute = AsyncMock(return_value=exec_res)
    app.dependency_overrides[get_current_principal] = lambda: _staff_principal(
        "candidate:read", "exam:reports:read", roles=("SUPPORT_READONLY",)
    )
    app.dependency_overrides[get_db_session] = lambda: db
    with TestClient(app) as client:
        assert client.get("/api/v1/staff/examination-attempts").status_code == 200
        assert (
            client.post(
                f"/api/v1/staff/reviews/{cid}/decide",
                headers=_csrf_headers(client),
                json={"action": "CONFIRMED", "decision_reason": "Should be forbidden"},
            ).status_code
            == 403
        )
        assert (
            client.post(
                f"/api/v1/staff/reviews/{cid}/reopen",
                headers=_csrf_headers(client),
                json={"reason": "Should be forbidden"},
            ).status_code
            == 403
        )
        assert (
            client.post(
                f"/api/v1/staff/examination-attempts/{aid}/review",
                headers=_csrf_headers(client),
                json={"action": "CONFIRMED", "decision_reason": "Should be forbidden"},
            ).status_code
            == 403
        )
