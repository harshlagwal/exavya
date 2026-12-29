"""Phase 3 tests for Staff Examination Management dashboard, Dossier, and Review actions."""

from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest
from app.common.auth import AuthenticatedPrincipal, get_current_principal
from app.core.config import Settings
from app.core.errors import AppError
from app.db.session import get_db_session
from app.main import create_app
from app.models import AuditEvent, EvidenceObject, ReviewCase
from app.modules.staff_operations.dossier import (
    decide_attempt_dossier_review,
    list_examination_attempts,
)
from app.modules.staff_operations.schemas import DossierReviewDecisionRequest
from fastapi.testclient import TestClient


def test_candidate_cannot_access_examination_attempts_or_dossier() -> None:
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
        r1 = client.get("/api/v1/staff/examination-attempts")
        assert r1.status_code == 403
        r2 = client.get(f"/api/v1/staff/examination-attempts/{uuid4()}/dossier")
        assert r2.status_code == 403


async def test_list_examination_attempts_returns_summary_and_paginated_rows() -> None:
    aid = uuid4()
    uid = uuid4()
    asid = uuid4()
    now = datetime.now(UTC)
    row_tuple = (
        SimpleNamespace(
            id=aid,
            started_at=now,
            submitted_at=now,
            status="UNDER_REVIEW",
            warning_count=3,
        ),
        SimpleNamespace(id=uid, email_normalized="c@example.edu"),
        SimpleNamespace(full_name="Asha Verma", programme="B.Tech CSE"),
        SimpleNamespace(id=uuid4(), canonical_name="IIT Patna"),
        SimpleNamespace(id=asid, title="Midterm Python"),
        SimpleNamespace(name="Computer Science"),
        SimpleNamespace(score=18.0, max_score=20.0),
        SimpleNamespace(id=uuid4(), status="OPEN", decision=None),
        3,
        2,
        1,
    )

    db = AsyncMock()
    db.scalar = AsyncMock(side_effect=[10, 8, 2, 1, 1, 5, 1])
    exec_res = MagicMock()
    exec_res.all.return_value = [row_tuple]
    db.execute = AsyncMock(return_value=exec_res)

    res = await list_examination_attempts(db, page=1, page_size=15)
    assert res.summary.total_attempts == 10
    assert res.summary.under_review == 1
    assert res.total == 1
    assert len(res.items) == 1
    assert res.items[0].candidate_name == "Asha Verma"
    assert res.items[0].evidence_available_count == 2
    assert res.items[0].evidence_failed_count == 1


async def test_decide_attempt_dossier_review_actions_and_audit() -> None:
    aid = uuid4()
    staff_id = uuid4()
    attempt = SimpleNamespace(id=aid, status="UNDER_REVIEW")
    review = ReviewCase(
        id=uuid4(), attempt_id=aid, status="OPEN", priority="HIGH", decision=None
    )
    ev = EvidenceObject(
        id=uuid4(),
        attempt_id=aid,
        object_key="attempts/a/e/1.jpg",
        sha256="a" * 64,
        content_type="image/jpeg",
        size_bytes=512,
        retention_until=datetime.now(UTC),
    )

    # 1) REQUEST_EXPLANATION keeps case IN_REVIEW without closing attempt
    db_req = AsyncMock()
    db_req.scalar = AsyncMock(side_effect=[attempt, review])
    db_req.add = MagicMock()
    db_req.commit = AsyncMock()
    res_req = await decide_attempt_dossier_review(
        db_req,
        attempt_id=aid,
        staff_user_id=staff_id,
        payload=DossierReviewDecisionRequest(
            action="REQUEST_EXPLANATION",
            decision_reason="Please clarify why a mobile phone appeared in frame.",
        ),
    )
    assert res_req.review_status == "IN_REVIEW"
    assert res_req.decision is None
    assert attempt.status == "UNDER_REVIEW"

    # 2) DISMISSED marks CLEARED + CLOSED, preserves evidence, transitions UNDER_REVIEW -> FINAL
    db_dis = AsyncMock()
    db_dis.scalar = AsyncMock(side_effect=[attempt, review])
    ev_scalars = MagicMock()
    ev_scalars.all.return_value = [ev]
    db_dis.scalars = AsyncMock(return_value=ev_scalars)
    db_dis.add = MagicMock()
    db_dis.commit = AsyncMock()
    res_dis = await decide_attempt_dossier_review(
        db_dis,
        attempt_id=aid,
        staff_user_id=staff_id,
        payload=DossierReviewDecisionRequest(
            action="DISMISSED",
            decision_reason="False positive: reflection on glasses, no phone present.",
        ),
    )
    assert res_dis.review_status == "CLOSED"
    assert res_dis.decision == "CLEARED"
    assert res_dis.attempt_status == "FINAL"
    assert ev.review_status == "DISMISSED"
    assert any(
        isinstance(c.args[0], AuditEvent) and c.args[0].action == "REVIEW_CASE_DECIDED"
        for c in db_dis.add.call_args_list
    )

    # 3) Short explanation rejected
    with pytest.raises(AppError) as exc:
        await decide_attempt_dossier_review(
            AsyncMock(scalar=AsyncMock(return_value=attempt)),
            attempt_id=aid,
            staff_user_id=staff_id,
            payload=DossierReviewDecisionRequest(action="CONFIRMED", decision_reason="ok"),
        )
    assert exc.value.status_code == 422
