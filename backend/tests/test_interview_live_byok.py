"""Unit tests for EXAVYA Live Voice BYOK session creation and completion persistence."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import UUID, uuid4

import pytest
from app.common.auth import AuthenticatedPrincipal
from app.core.config import Settings
from app.core.errors import AppError
from app.models.interview import InterviewQuestion
from app.modules.interviews import service
from app.modules.interviews.crypto import encrypt_text
from app.modules.interviews.schemas import InterviewReportOut, RubricCategoriesOut


def _candidate_principal(user_id: UUID | None = None) -> AuthenticatedPrincipal:
    return AuthenticatedPrincipal(
        user_id=user_id or uuid4(),
        session_id=uuid4(),
        email="candidate@example.com",
        roles=frozenset({"CANDIDATE"}),
        permissions=frozenset(),
    )


def _mock_db_with_interview(
    interview: SimpleNamespace, user: SimpleNamespace | None = None
) -> MagicMock:
    db = MagicMock()
    execute_results = [
        SimpleNamespace(scalar_one_or_none=lambda: interview),
        SimpleNamespace(scalar_one_or_none=lambda: user),
        SimpleNamespace(scalar_one_or_none=lambda: None),
    ]
    db.execute = AsyncMock(side_effect=execute_results)
    db.commit = AsyncMock()
    db.flush = AsyncMock()
    db.add = MagicMock()
    return db


@pytest.mark.asyncio
async def test_live_byok_session_grounds_role_resume_and_hides_key() -> None:
    """Verify BYOK live session grounds resume/role, forbids Google/Gemini, and omits raw key."""
    uid = uuid4()
    principal = _candidate_principal(uid)
    interview = SimpleNamespace(
        id=uuid4(),
        user_id=uid,
        discipline="IT / Computer Science",
        role_title="Backend Python Intern",
        language="en-IN",
        consent_accepted=True,
        status="READY",
        started_at=None,
        resume_summary_encrypted=encrypt_text(
            "Skills: Python, FastAPI, PostgreSQL. Project: Exavya AI."
        ),
    )
    user = SimpleNamespace(id=uid, email_normalized="candidate@example.com")
    db = _mock_db_with_interview(interview, user)

    captured_kwargs: dict[str, object] = {}

    def _fake_create_interaction(**kwargs: Any) -> tuple[str, str, str]:
        captured_kwargs.update(kwargs)
        return "interaction_test_123", "ephemeral_token_abc", "2026-12-25T13:05:00+00:00"

    with patch(
        "app.modules.gemini_live_lab.service.create_interaction_and_token_sync",
        side_effect=_fake_create_interaction,
    ):
        session_out = await service.create_live_interview_session(
            db,
            principal,
            interview.id,
            gemini_api_key="AIzaFakeKeyDoNotPersist12345",
            language="hinglish",
            settings=Settings(),
        )

    assert session_out["interaction_id"] == "interaction_test_123"
    assert session_out["auth_token"] == "ephemeral_token_abc"
    assert session_out["expires_at"] == "2026-12-25T13:05:00+00:00"
    assert session_out["max_session_seconds"] == 300
    assert captured_kwargs.get("max_session_seconds") == 300
    assert "AIzaFakeKeyDoNotPersist12345" not in str(session_out)
    assert interview.status == "IN_PROGRESS"

    sys_prompt = str(captured_kwargs.get("system_instruction_override", ""))
    assert "EXAVYA AI Interviewer" in sys_prompt
    assert "NEVER mention Google, Gemini" in sys_prompt
    assert "Backend Python Intern" in sys_prompt
    assert "FastAPI" in sys_prompt


@pytest.mark.asyncio
async def test_live_byok_session_enforces_ownership() -> None:
    """Verify another candidate cannot open a live session on someone else's interview."""
    owner_id = uuid4()
    other_principal = _candidate_principal(uuid4())
    interview = SimpleNamespace(
        id=uuid4(),
        user_id=owner_id,
        consent_accepted=True,
        status="READY",
    )
    db = _mock_db_with_interview(interview)
    with pytest.raises(AppError) as exc_info:
        await service.create_live_interview_session(
            db,
            other_principal,
            interview.id,
            gemini_api_key="AIzaFakeKeyDoNotPersist12345",
            language="en-IN",
            settings=Settings(),
        )
    assert exc_info.value.status_code == 403


@pytest.mark.asyncio
async def test_live_byok_session_failure_preserves_ready_state() -> None:
    """Verify transient provider failure raises 502 without changing READY interview state."""
    uid = uuid4()
    principal = _candidate_principal(uid)
    interview = SimpleNamespace(
        id=uuid4(),
        user_id=uid,
        discipline="IT / Computer Science",
        role_title="AI Engineer",
        language="en-IN",
        consent_accepted=True,
        status="READY",
        started_at=None,
        resume_summary_encrypted=None,
    )
    user = SimpleNamespace(id=uid, email_normalized="candidate@example.com")
    db = _mock_db_with_interview(interview, user)

    with (
        patch(
            "app.modules.gemini_live_lab.service.create_interaction_and_token_sync",
            side_effect=RuntimeError("upstream failure"),
        ),
        pytest.raises(AppError) as exc_info,
    ):
        await service.create_live_interview_session(
            db,
            principal,
            interview.id,
            gemini_api_key="AIzaFakeKeyDoNotPersist12345",
            language="en-IN",
            settings=Settings(),
        )

    assert exc_info.value.status_code == 502
    assert interview.status == "READY"
    assert interview.started_at is None
    assert not db.commit.called


@pytest.mark.asyncio
async def test_complete_live_interview_persists_turns_and_proctoring_warnings() -> None:
    """Verify live transcript turns and 3-warning termination are saved and evaluated."""
    uid = uuid4()
    principal = _candidate_principal(uid)
    interview = SimpleNamespace(
        id=uuid4(),
        user_id=uid,
        status="IN_PROGRESS",
        error_message=None,
        ai_report_encrypted=None,
    )
    db = MagicMock()
    db.execute = AsyncMock(
        return_value=SimpleNamespace(scalar_one_or_none=lambda: interview)
    )
    db.flush = AsyncMock()
    added_rows: list[object] = []

    def _capture_row(row: object) -> None:
        added_rows.append(row)

    db.add = MagicMock(side_effect=_capture_row)

    dummy_report = InterviewReportOut(
        score=7.5,
        confidence=0.85,
        categories=RubricCategoriesOut(
            communication_clarity=8.0,
            role_knowledge=7.5,
            answer_accuracy=7.5,
            project_understanding=7.5,
            problem_solving=7.0,
            explanation_quality=7.5,
        ),
        strengths=["Clear FastAPI explanation"],
        gaps=[],
        evidence_quotes=["built Exavya AI with FastAPI"],
        summary="Strong technical clarity.",
    )

    with (
        patch.object(service, "_load_questions_with_answers", AsyncMock(return_value=[])),
        patch.object(service, "_finalize_interview", AsyncMock(return_value=dummy_report)),
    ):
        report = await service.complete_live_interview(
            db,
            principal,
            interview.id,
            turns=[
                ("model", "Welcome! Which role are you applying for?"),
                ("user", "Backend Python Intern, I built Exavya AI with FastAPI."),
                ("model", "How did you structure PostgreSQL persistence?"),
                ("user", "Async SQLAlchemy with Alembic."),
            ],
            termination_reason="PROCTORING_TERMINATED",
            proctoring_warnings=[
                "Warning 1/3: Face not visible",
                "Warning 2/3: Looking away",
                "Warning 3/3: Looking away",
            ],
            duration_sec=142.5,
        )

    assert report.score == 7.5
    assert interview.error_message is not None
    assert "PROCTORING_TERMINATED" in interview.error_message
    question_rows = [r for r in added_rows if isinstance(r, InterviewQuestion)]
    assert len(question_rows) == 2
