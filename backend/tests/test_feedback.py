"""Unit tests for candidate feedback, anonymous staff moderation, and public reviews."""

from __future__ import annotations

from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest

from app.common.auth import AuthenticatedPrincipal
from app.core.errors import AppError
from app.modules.feedback import service
from app.modules.feedback.schemas import (
    ModerateFeedbackRequest,
    StaffFeedbackItemOut,
    UpdateFeedbackPermissionRequest,
)


class _ScalarResult:
    def __init__(self, value: object) -> None:
        self._value = value

    def scalar_one_or_none(self) -> object:
        return self._value

    def one(self) -> object:
        return self._value

    def all(self) -> list[object]:
        return list(self._value) if isinstance(self._value, (list, tuple)) else []

    def scalars(self) -> _ScalarResult:
        return self


class _FakeDB:
    def __init__(self, results: list[object]) -> None:
        self._results = list(results)
        self.added: list[object] = []
        self.committed = 0

    async def execute(self, _stmt: object) -> _ScalarResult:
        return _ScalarResult(self._results.pop(0))

    def add(self, obj: object) -> None:
        self.added.append(obj)

    async def commit(self) -> None:
        self.committed += 1

    async def refresh(self, _obj: object) -> None:
        return None


def _candidate(user_id: UUID | None = None) -> AuthenticatedPrincipal:
    return AuthenticatedPrincipal(
        user_id=user_id or uuid4(),
        session_id=uuid4(),
        email="candidate@example.edu",
        roles=frozenset({"CANDIDATE"}),
        permissions=frozenset(),
    )


def _staff() -> AuthenticatedPrincipal:
    return AuthenticatedPrincipal(
        user_id=uuid4(),
        session_id=uuid4(),
        email="staff@example.edu",
        roles=frozenset({"REVIEWER"}),
        permissions=frozenset(),
    )


@pytest.mark.asyncio
async def test_rejects_in_progress_exam_attempt() -> None:
    """Point 8: Only submitted exam attempts accept feedback."""
    user = _candidate()
    attempt_id = uuid4()
    db = _FakeDB([SimpleNamespace(id=attempt_id, candidate_user_id=user.user_id, status="IN_PROGRESS")])
    with pytest.raises(AppError) as exc:
        await service._verify_target_eligible_and_owned(db, user, "EXAM", attempt_id)  # type: ignore[arg-type]
    assert exc.value.code == "INVALID_STATE"


@pytest.mark.asyncio
async def test_rejects_cancelled_interview() -> None:
    """Point 8: Cancelled or abandoned interviews cannot receive feedback."""
    user = _candidate()
    interview_id = uuid4()
    db = _FakeDB([SimpleNamespace(id=interview_id, user_id=user.user_id, status="CANCELLED")])
    with pytest.raises(AppError) as exc:
        await service._verify_target_eligible_and_owned(db, user, "INTERVIEW", interview_id)  # type: ignore[arg-type]
    assert exc.value.code == "INVALID_STATE"


@pytest.mark.asyncio
async def test_permission_reenable_and_name_mode_change_reset_to_pending() -> None:
    """Point 2: Turning permission back on or changing display name mode resets status to PENDING."""
    user = _candidate()
    row = SimpleNamespace(
        id=uuid4(),
        user_id=user.user_id,
        target_type="EXAM",
        target_id=uuid4(),
        overall_rating=5,
        sub_rating_1=5,
        sub_rating_2=4,
        sub_rating_3=5,
        comment="Great experience",
        publish_permission=False,
        display_name_mode="VERIFIED",
        first_name_snapshot=None,
        moderation_status="APPROVED",
        moderation_reason=None,
        moderated_by=uuid4(),
        moderated_at=datetime.now(UTC),
        created_at=datetime.now(UTC),
    )
    db = _FakeDB([row, SimpleNamespace(full_name="Harsh Lagwal")])
    out = await service.update_feedback_permission(
        db,  # type: ignore[arg-type]
        user,
        row.id,
        UpdateFeedbackPermissionRequest(publish_permission=True, display_name_mode="FIRST_NAME"),
    )
    assert out.moderation_status == "PENDING"
    assert row.moderated_by is None
    assert row.moderated_at is None
    assert row.first_name_snapshot == "Harsh"


@pytest.mark.asyncio
async def test_hide_requires_category_reason() -> None:
    """Point 3: Hide action requires a valid category reason."""
    row = SimpleNamespace(id=uuid4(), moderation_status="PENDING")
    db = _FakeDB([row])
    with pytest.raises(AppError) as exc:
        await service.moderate_feedback(
            db,  # type: ignore[arg-type]
            _staff(),
            row.id,
            ModerateFeedbackRequest(action="HIDE", reason=None),
        )
    assert exc.value.code == "REASON_REQUIRED"


def test_staff_dto_omits_candidate_identity_and_score() -> None:
    """Point 4: Staff DTO must never expose candidate identity or exam/interview score."""
    fields = set(StaffFeedbackItemOut.model_fields.keys())
    for forbidden in ("user_id", "email", "full_name", "first_name", "institution", "score", "final_score"):
        assert forbidden not in fields


def test_detect_pii_flags_email_and_phone() -> None:
    """Point 7: Server-side PII warning catches email and phone numbers."""
    assert service.detect_pii("Contact me at test.user@gmail.com") is True
    assert service.detect_pii("Call me on +91 98765 43210") is True
    assert service.detect_pii("Smooth exam and clear instructions!") is False


@pytest.mark.asyncio
async def test_public_hidden_when_fewer_than_5_distinct_candidates() -> None:
    """Point 5: 10 ratings from only 4 distinct candidates must NOT unlock the public section."""
    db = _FakeDB([(4.8, 10, 4)])
    out = await service.get_public_feedback(db)  # type: ignore[arg-type]
    assert out.visible is False
    assert out.reviews == []
    assert out.distinct_candidates == 4
