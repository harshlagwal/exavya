"""Milestone 5 tests for attempt state machine, scoring, idempotency, and safe DTOs."""

from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from app.common.auth import AuthenticatedPrincipal, get_current_principal
from app.core.config import Settings
from app.core.errors import AppError
from app.db.base import Base
from app.db.session import get_db_session
from app.main import create_app
from app.modules.attempts.schemas import AttemptOptionDTO, AttemptQuestionDTO
from app.modules.attempts.service import compute_score, validate_attempt_transition
from fastapi.testclient import TestClient


def test_milestone_5_tables_registered() -> None:
    expected = {
        "app.exam_attempts",
        "app.attempt_questions",
        "app.attempt_question_option_order",
        "app.attempt_answers",
        "app.attempt_results",
    }
    assert expected.issubset(Base.metadata.tables.keys())


def test_attempt_state_machine_transitions() -> None:
    validate_attempt_transition("IN_PROGRESS", "SUBMITTED")
    validate_attempt_transition("IN_PROGRESS", "TIMED_OUT")
    validate_attempt_transition("SUBMITTED", "GRADED")
    validate_attempt_transition("GRADED", "FINAL")

    with pytest.raises(AppError) as exc_info:
        validate_attempt_transition("FINAL", "IN_PROGRESS")
    assert exc_info.value.code == "INVALID_ATTEMPT_TRANSITION"


def test_compute_score_handles_correct_wrong_and_unanswered() -> None:
    aq1, aq2, aq3 = uuid4(), uuid4(), uuid4()
    opt_a, opt_b = uuid4(), uuid4()

    score, max_score, correct, incorrect, unanswered = compute_score(
        question_ids_and_marks=[(aq1, 1.0), (aq2, 2.0), (aq3, 1.0)],
        answers_by_aq_id={aq1: opt_a, aq2: opt_b, aq3: None},
        keys_by_aq_id={
            aq1: (opt_a, 1.0, 0.25),
            aq2: (opt_a, 2.0, 0.5),
            aq3: (opt_a, 1.0, 0.0),
        },
    )
    assert score == 0.5  # +1.0 - 0.5 + 0
    assert max_score == 4.0
    assert (correct, incorrect, unanswered) == (1, 1, 1)


def test_attempt_dtos_never_include_answer_keys() -> None:
    q_fields = set(AttemptQuestionDTO.model_fields.keys())
    o_fields = set(AttemptOptionDTO.model_fields.keys())
    assert "correct_option_id" not in q_fields
    assert "is_correct" not in o_fields


def test_start_attempt_requires_idempotency_key_header() -> None:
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
            f"/api/v1/assignments/{uuid4()}/attempts",
            headers={"X-CSRF-Token": "csrf-tok"},
        )
        assert resp.status_code == 422
