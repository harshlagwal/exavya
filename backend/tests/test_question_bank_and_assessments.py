"""Milestone 4 tests for question bank, answer-key isolation, blueprints, and RBAC."""

from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from app.common.auth import AuthenticatedPrincipal, get_current_principal
from app.core.config import Settings
from app.db.base import Base
from app.db.session import get_db_session
from app.main import create_app
from app.models import QuestionAnswerKey
from app.modules.assignments.schemas import CandidateAssignmentItem, CreateAssignmentRequest
from app.modules.question_bank.schemas import CreateQuestionVersionRequest, QuestionOptionInput
from fastapi.testclient import TestClient
from pydantic import ValidationError


def test_answer_key_model_is_in_private_schema() -> None:
    assert QuestionAnswerKey.__table__.schema == "private"
    expected_tables = {
        "app.question_banks",
        "app.questions",
        "app.question_versions",
        "app.question_options",
        "private.question_answer_keys",
        "app.assessments",
        "app.assessment_blueprints",
        "app.assessment_assignments",
    }
    assert expected_tables.issubset(Base.metadata.tables.keys())


def test_candidate_assignment_dto_never_exposes_answer_keys() -> None:
    fields = set(CandidateAssignmentItem.model_fields.keys())
    assert "correct_option_id" not in fields
    assert "answer_key" not in fields


def test_question_version_validates_correct_option_key() -> None:
    with pytest.raises(ValidationError):
        CreateQuestionVersionRequest(
            stem_json={"text": "What is 2 + 2?"},
            options=[
                QuestionOptionInput(option_key="A", content_json={"text": "3"}),
                QuestionOptionInput(option_key="B", content_json={"text": "4"}),
            ],
            correct_option_key="C",
        )


def test_assignment_validates_window_and_target() -> None:
    now = datetime.now(UTC)
    with pytest.raises(ValidationError):
        CreateAssignmentRequest(
            assessment_id=uuid4(),
            candidate_user_id=uuid4(),
            opens_at=now,
            closes_at=now - timedelta(minutes=10),
        )
    with pytest.raises(ValidationError):
        CreateAssignmentRequest(
            assessment_id=uuid4(),
            opens_at=now,
            closes_at=now + timedelta(hours=1),
        )


def test_candidate_cannot_access_staff_question_bank_or_assessments() -> None:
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
        qb_resp = client.post(
            "/api/v1/staff/question-banks",
            headers={"X-CSRF-Token": "csrf-tok"},
            json={"subject_id": str(uuid4()), "name": "Python Bank"},
        )
        assert qb_resp.status_code == 403

        assess_resp = client.post(
            "/api/v1/staff/assessments",
            headers={"X-CSRF-Token": "csrf-tok"},
            json={
                "subject_id": str(uuid4()),
                "title": "Python Test",
                "duration_seconds": 1200,
                "question_count": 20,
                "blueprints": [{"question_bank_id": str(uuid4()), "questions_to_draw": 20}],
            },
        )
        assert assess_resp.status_code == 403
