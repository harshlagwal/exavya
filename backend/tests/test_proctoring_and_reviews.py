"""Milestone 6 tests for proctoring allowlists, CV non-auto-fail policy, debounce, and RBAC."""

from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock
from uuid import uuid4

from app.common.auth import AuthenticatedPrincipal, get_current_principal
from app.core.config import Settings
from app.db.base import Base
from app.db.session import get_db_session
from app.main import create_app
from app.modules.proctoring.policy import evaluate_event_policy
from fastapi.testclient import TestClient


def test_milestone_6_tables_registered() -> None:
    expected = {
        "app.consent_records",
        "app.proctoring_sessions",
        "app.proctoring_events",
        "app.attempt_warnings",
        "app.review_cases",
        "app.candidate_appeals",
        "app.evidence_objects",
    }
    assert expected.issubset(Base.metadata.tables.keys())


def test_cv_face_absent_never_auto_warns_and_phone_escalates_on_third() -> None:
    now = datetime.now(UTC)
    absent = evaluate_event_policy(
        event_type="FACE_ABSENT",
        source="CV_MODEL",
        confidence=0.85,
        current_warning_count=2,
        last_same_warning_at=None,
        now=now,
    )
    assert absent.issue_warning is False
    assert absent.trigger_auto_submit is False

    third_phone = evaluate_event_policy(
        event_type="PHONE_LIKE_OBJECT",
        source="CV_MODEL",
        confidence=0.95,
        current_warning_count=2,
        last_same_warning_at=now - timedelta(seconds=20),
        now=now,
    )
    assert third_phone.issue_warning is True
    assert third_phone.trigger_auto_submit is True
    assert third_phone.route_to_human_review is True
    assert third_phone.review_priority == "HIGH"


def test_warning_policy_debounces_and_auto_submits_on_third_warning() -> None:
    now = datetime.now(UTC)
    debounced = evaluate_event_policy(
        event_type="VISIBILITY_HIDDEN",
        source="BROWSER",
        confidence=None,
        current_warning_count=1,
        last_same_warning_at=now - timedelta(seconds=3),
        now=now,
    )
    assert debounced.issue_warning is False

    third = evaluate_event_policy(
        event_type="VISIBILITY_HIDDEN",
        source="BROWSER",
        confidence=None,
        current_warning_count=2,
        last_same_warning_at=now - timedelta(seconds=30),
        now=now,
    )
    assert third.issue_warning is True
    assert third.trigger_auto_submit is True
    assert third.route_to_human_review is True


def test_proctoring_event_rejects_client_warning_count_or_is_cheating() -> None:
    settings = Settings(app_env="test", redis_url="")
    app = create_app(settings)
    app.dependency_overrides[get_current_principal] = lambda: AuthenticatedPrincipal(
        user_id=uuid4(),
        session_id=uuid4(),
        email="candidate@example.edu",
        roles=frozenset({"CANDIDATE"}),
        permissions=frozenset(),
    )
    app.dependency_overrides[get_db_session] = lambda: AsyncMock()

    with TestClient(app) as client:
        client.cookies.set(settings.csrf_cookie_name, "csrf-tok")
        resp = client.post(
            f"/api/v1/attempts/{uuid4()}/proctoring-events",
            headers={"X-CSRF-Token": "csrf-tok"},
            json={
                "event_type": "VISIBILITY_HIDDEN",
                "source": "BROWSER",
                "client_occurred_at": datetime.now(UTC).isoformat(),
                "warning_count": 3,
                "is_cheating": True,
            },
        )
        assert resp.status_code == 422


def test_candidate_cannot_access_staff_review_queue() -> None:
    settings = Settings(app_env="test", redis_url="")
    app = create_app(settings)
    app.dependency_overrides[get_current_principal] = lambda: AuthenticatedPrincipal(
        user_id=uuid4(),
        session_id=uuid4(),
        email="candidate@example.edu",
        roles=frozenset({"CANDIDATE"}),
        permissions=frozenset(),
    )
    app.dependency_overrides[get_db_session] = lambda: AsyncMock()

    with TestClient(app) as client:
        resp = client.get("/api/v1/staff/reviews")
        assert resp.status_code == 403


def test_cv_low_confidence_phone_does_not_warn_submit_or_route_to_review() -> None:
    now = datetime.now(UTC)
    outcome = evaluate_event_policy(
        event_type="PHONE_LIKE_OBJECT",
        source="CV_MODEL",
        confidence=0.62,
        current_warning_count=2,
        last_same_warning_at=None,
        now=now,
    )
    assert outcome.issue_warning is False
    assert outcome.trigger_auto_submit is False
    assert outcome.route_to_human_review is False


def test_proctoring_event_schema_accepts_structured_cv_phone_metadata() -> None:
    from app.modules.proctoring.schemas import ProctoringEventRequest

    occurred_at = datetime.now(UTC)
    req = ProctoringEventRequest(
        event_type="PHONE_LIKE_OBJECT",
        source="CV_MODEL",
        confidence=0.824,
        client_occurred_at=occurred_at,
        metadata={
            "detection_class": "cell phone",
            "confidence": 0.824,
            "consecutive_frames": 3,
            "threshold": 0.7,
            "client_timestamp": occurred_at.isoformat(),
        },
    )
    assert req.event_type == "PHONE_LIKE_OBJECT"
    assert req.metadata["consecutive_frames"] == 3
