"""Phase 2 tests for server-authoritative 3-warning CV escalation and final evidence upload."""

import io
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

import pytest
from app.core.config import Settings
from app.core.errors import AppError
from app.models import EvidenceObject, ReviewCase
from app.modules.proctoring.policy import WarningPolicyConfig, evaluate_event_policy
from app.modules.proctoring.schemas import ProctoringEventRequest
from app.modules.proctoring.service import ingest_proctoring_event, upload_event_evidence
from app.modules.proctoring.storage import LocalPrivateEvidenceStorage
from PIL import Image


def _jpeg_bytes() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (320, 240), color=(24, 119, 242)).save(buf, format="JPEG")
    return buf.getvalue()


def test_cv_grace_period_and_absence_rearm_rules() -> None:
    now = datetime.now(UTC)
    policy = WarningPolicyConfig(max_warnings=3, cv_grace_seconds=15, cv_absence_rearm_seconds=5)

    # First warning always eligible
    w1 = evaluate_event_policy(
        event_type="PHONE_LIKE_OBJECT",
        source="CV_MODEL",
        confidence=0.85,
        current_warning_count=0,
        last_same_warning_at=None,
        now=now,
        policy=policy,
    )
    assert w1.issue_warning is True
    assert w1.trigger_auto_submit is False

    # Continuous detection within 15s grace period does NOT warn again
    within_grace = evaluate_event_policy(
        event_type="PHONE_LIKE_OBJECT",
        source="CV_MODEL",
        confidence=0.88,
        current_warning_count=1,
        last_same_warning_at=now - timedelta(seconds=10),
        now=now,
        rearmed_after_absence=False,
        policy=policy,
    )
    assert within_grace.issue_warning is False
    assert within_grace.route_to_human_review is True

    # After 15s grace period, renewed confirmation issues Warning 2
    after_grace = evaluate_event_policy(
        event_type="PHONE_LIKE_OBJECT",
        source="CV_MODEL",
        confidence=0.88,
        current_warning_count=1,
        last_same_warning_at=now - timedelta(seconds=16),
        now=now,
        rearmed_after_absence=False,
        policy=policy,
    )
    assert after_grace.issue_warning is True
    assert after_grace.trigger_auto_submit is False

    # Disappearance >= 5s re-arms after 5s elapsed
    rearmed_ok = evaluate_event_policy(
        event_type="PHONE_LIKE_OBJECT",
        source="CV_MODEL",
        confidence=0.88,
        current_warning_count=1,
        last_same_warning_at=now - timedelta(seconds=6),
        now=now,
        rearmed_after_absence=True,
        policy=policy,
    )
    assert rearmed_ok.issue_warning is True

    # Rapid retry < 5s cannot bypass even if client claims rearmed_after_absence=True
    too_fast = evaluate_event_policy(
        event_type="PHONE_LIKE_OBJECT",
        source="CV_MODEL",
        confidence=0.88,
        current_warning_count=1,
        last_same_warning_at=now - timedelta(seconds=2),
        now=now,
        rearmed_after_absence=True,
        policy=policy,
    )
    assert too_fast.issue_warning is False


async def test_ingest_three_warnings_escalates_and_holds_for_review() -> None:
    uid = uuid4()
    aid = uuid4()
    attempt = SimpleNamespace(
        id=aid,
        candidate_user_id=uid,
        status="IN_PROGRESS",
        warning_count=0,
    )

    def make_db(last_warning_at: datetime | None, dup: object | None = None) -> AsyncMock:
        db = AsyncMock()
        last_w = SimpleNamespace(issued_at=last_warning_at) if last_warning_at else None
        # scalar calls: attempt, [dup if dedupe_key], last_warning, existing_review_case
        scalars = [attempt]
        if dup is not None:
            scalars.append(dup)
        else:
            scalars.extend([last_w, None])
        db.scalar = AsyncMock(side_effect=scalars)
        db.add = MagicMock()

        def assign_ids() -> None:
            for call in db.add.call_args_list:
                obj = call.args[0]
                if getattr(obj, "id", None) is None:
                    obj.id = uuid4()

        db.flush = AsyncMock(side_effect=assign_ids)
        db.commit = AsyncMock()
        return db

    # Warning 1
    res1 = await ingest_proctoring_event(
        make_db(None),
        attempt_id=aid,
        candidate_user_id=uid,
        payload=ProctoringEventRequest(
            event_type="PHONE_LIKE_OBJECT",
            source="CV_MODEL",
            confidence=0.85,
            client_occurred_at=datetime.now(UTC),
        ),
    )
    assert res1.warning_issued is True
    assert res1.warning_count == 1
    assert res1.attempt_status == "IN_PROGRESS"
    assert "Warning 1 of 3" in (res1.warning_message or "")

    # Duplicate dedupe_key replay does not increment warning_count
    dup_res = await ingest_proctoring_event(
        make_db(None, dup=SimpleNamespace(id=res1.event_id)),
        attempt_id=aid,
        candidate_user_id=uid,
        payload=ProctoringEventRequest(
            event_type="PHONE_LIKE_OBJECT",
            source="CV_MODEL",
            confidence=0.85,
            client_occurred_at=datetime.now(UTC),
            dedupe_key="evt-dup-1",
        ),
    )
    assert dup_res.warning_issued is False
    assert dup_res.warning_count == 1

    # Warning 2 after 16s
    res2 = await ingest_proctoring_event(
        make_db(datetime.now(UTC) - timedelta(seconds=16)),
        attempt_id=aid,
        candidate_user_id=uid,
        payload=ProctoringEventRequest(
            event_type="PHONE_LIKE_OBJECT",
            source="CV_MODEL",
            confidence=0.9,
            client_occurred_at=datetime.now(UTC),
        ),
    )
    assert res2.warning_issued is True
    assert res2.warning_count == 2
    assert res2.attempt_status == "IN_PROGRESS"
    assert "Warning 2 of 3" in (res2.warning_message or "")

    # Warning 3 terminates via grade_and_finalize_attempt(..., hold_for_review=True)
    async def fake_finalize(db: AsyncMock, *, attempt: SimpleNamespace, **kwargs: object) -> None:
        assert kwargs.get("hold_for_review") is True
        attempt.status = "UNDER_REVIEW"

    with patch(
        "app.modules.proctoring.service.grade_and_finalize_attempt",
        side_effect=fake_finalize,
    ):
        db3 = make_db(datetime.now(UTC) - timedelta(seconds=16))
        res3 = await ingest_proctoring_event(
            db3,
            attempt_id=aid,
            candidate_user_id=uid,
            payload=ProctoringEventRequest(
                event_type="PHONE_LIKE_OBJECT",
                source="CV_MODEL",
                confidence=0.92,
                client_occurred_at=datetime.now(UTC),
            ),
        )
    assert res3.warning_issued is True
    assert res3.warning_count == 3
    assert res3.attempt_status == "UNDER_REVIEW"
    assert any(
        isinstance(c.args[0], ReviewCase) and c.args[0].priority == "HIGH"
        for c in db3.add.call_args_list
    )


async def test_post_termination_upload_window_and_failed_retry(tmp_path: Path) -> None:
    uid = uuid4()
    aid = uuid4()
    final_eid = uuid4()
    other_eid = uuid4()
    store = LocalPrivateEvidenceStorage(tmp_path)
    settings = Settings(
        app_env="test",
        evidence_storage_backend="local",
        evidence_post_termination_window_seconds=60,
        proctoring_max_warnings=3,
    )

    attempt_recent = SimpleNamespace(
        id=aid,
        candidate_user_id=uid,
        status="UNDER_REVIEW",
        submission_reason="WARNING_THRESHOLD_REACHED",
        submitted_at=datetime.now(UTC) - timedelta(seconds=10),
    )
    final_event = SimpleNamespace(
        id=final_eid, attempt_id=aid, event_type="PHONE_LIKE_OBJECT", confidence=0.91
    )
    final_warning = SimpleNamespace(
        id=uuid4(), attempt_id=aid, source_event_id=final_eid, warning_number=3
    )

    # 1) Final warning event within 60s window succeeds
    db_ok = AsyncMock()
    db_ok.scalar = AsyncMock(side_effect=[attempt_recent, final_warning, final_event, None])
    db_ok.add = MagicMock()
    db_ok.flush = AsyncMock()
    db_ok.commit = AsyncMock()

    res = await upload_event_evidence(
        db_ok,
        attempt_id=aid,
        event_id=final_eid,
        candidate_user_id=uid,
        raw_bytes=_jpeg_bytes(),
        storage=store,
        settings=settings,
    )
    assert res.storage_status == "AVAILABLE"

    # 2) Unrelated event on terminated attempt is rejected
    db_other = AsyncMock()
    db_other.scalar = AsyncMock(side_effect=[attempt_recent, None])
    with pytest.raises(AppError) as exc_other:
        await upload_event_evidence(
            db_other,
            attempt_id=aid,
            event_id=other_eid,
            candidate_user_id=uid,
            raw_bytes=_jpeg_bytes(),
            storage=store,
            settings=settings,
        )
    assert exc_other.value.status_code == 409

    # 3) Expired 60s window is rejected
    attempt_old = SimpleNamespace(
        id=aid,
        candidate_user_id=uid,
        status="UNDER_REVIEW",
        submission_reason="WARNING_THRESHOLD_REACHED",
        submitted_at=datetime.now(UTC) - timedelta(seconds=120),
    )
    db_old = AsyncMock()
    db_old.scalar = AsyncMock(side_effect=[attempt_old])
    with pytest.raises(AppError) as exc_old:
        await upload_event_evidence(
            db_old,
            attempt_id=aid,
            event_id=final_eid,
            candidate_user_id=uid,
            raw_bytes=_jpeg_bytes(),
            storage=store,
            settings=settings,
        )
    assert exc_old.value.status_code == 409

    # 4) Retrying a FAILED evidence row updates it cleanly without creating a duplicate row
    failed_row = EvidenceObject(
        id=uuid4(),
        attempt_id=aid,
        event_id=final_eid,
        candidate_user_id=uid,
        evidence_type="PHONE_DETECTION",
        object_key=f"failed/{aid}/{final_eid}/1",
        sha256="0" * 64,
        content_type="image/jpeg",
        size_bytes=0,
        storage_status="FAILED",
        review_status="PENDING",
        retention_until=datetime.now(UTC) + timedelta(days=30),
    )
    db_retry = AsyncMock()
    db_retry.scalar = AsyncMock(
        side_effect=[attempt_recent, final_warning, final_event, failed_row]
    )
    db_retry.add = MagicMock()
    db_retry.flush = AsyncMock()
    db_retry.commit = AsyncMock()

    retried = await upload_event_evidence(
        db_retry,
        attempt_id=aid,
        event_id=final_eid,
        candidate_user_id=uid,
        raw_bytes=_jpeg_bytes(),
        storage=store,
        settings=settings,
    )
    assert retried.evidence_id == failed_row.id
    assert retried.storage_status == "AVAILABLE"
    assert retried.duplicate is False
    assert not any(isinstance(c.args[0], EvidenceObject) for c in db_retry.add.call_args_list)
