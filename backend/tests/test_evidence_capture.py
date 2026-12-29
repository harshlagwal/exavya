"""Phase 1 tests for secure evidence validation, private storage, upload, and retrieval."""

import hashlib
import io
import os
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest
from app.common.auth import AuthenticatedPrincipal, get_current_principal
from app.core.config import Settings
from app.core.errors import AppError
from app.db.session import get_db_session
from app.main import create_app
from app.models import EvidenceObject
from app.modules.proctoring.image_processor import (
    InvalidEvidenceImageError,
    validate_and_reencode_evidence_image,
)
from app.modules.proctoring.service import retrieve_staff_evidence, upload_event_evidence
from app.modules.proctoring.storage import EvidenceStorageError, LocalPrivateEvidenceStorage
from fastapi.testclient import TestClient
from PIL import Image


def _make_image_bytes(
    fmt: str, size: tuple[int, int] = (640, 480), *, with_exif: bool = False
) -> bytes:
    img = Image.new("RGB", size, color=(24, 119, 242))
    buf = io.BytesIO()
    if with_exif and fmt == "JPEG":
        exif = img.getexif()
        exif[0x010F] = "TestCameraMaker"
        img.save(buf, format=fmt, exif=exif)
    else:
        img.save(buf, format=fmt)
    return buf.getvalue()


def _mock_db_with_scalars(scalars_list: list[object]) -> AsyncMock:
    db = AsyncMock()
    db.scalar = AsyncMock(side_effect=scalars_list)
    db.add = MagicMock()
    db.flush = AsyncMock()
    db.commit = AsyncMock()
    db.rollback = AsyncMock()
    return db


def test_valid_jpeg_strips_exif_and_computes_sha256() -> None:
    raw = _make_image_bytes("JPEG", (1600, 1200), with_exif=True)
    processed = validate_and_reencode_evidence_image(raw)
    assert processed.content_type == "image/jpeg"
    assert processed.width <= 1280
    assert processed.height <= 720
    assert processed.sha256 == hashlib.sha256(processed.data).hexdigest()
    with Image.open(io.BytesIO(processed.data)) as out_img:
        assert out_img.format == "JPEG"
        assert len(out_img.getexif()) == 0


def test_valid_webp_reencodes_to_jpeg() -> None:
    raw = _make_image_bytes("WEBP", (640, 480))
    processed = validate_and_reencode_evidence_image(raw)
    assert processed.content_type == "image/jpeg"
    assert processed.width == 640
    assert processed.height == 480


@pytest.mark.parametrize(
    "payload",
    [
        b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>",
        b"<html><body>not an image</body></html>",
        b"MZ\x90\x00\x03\x00\x00\x00",
        _make_image_bytes("PNG", (64, 64)),
        b"\xff\xd8\xff\xe0truncated-jpeg",
    ],
)
def test_rejects_invalid_and_malformed_images(payload: bytes) -> None:
    with pytest.raises(InvalidEvidenceImageError):
        validate_and_reencode_evidence_image(payload)


def test_rejects_oversized_image() -> None:
    raw = _make_image_bytes("JPEG", (640, 480))
    with pytest.raises(InvalidEvidenceImageError):
        validate_and_reencode_evidence_image(raw, max_bytes=100)


def test_local_storage_blocks_path_traversal(tmp_path: Path) -> None:
    store = LocalPrivateEvidenceStorage(tmp_path)
    with pytest.raises(EvidenceStorageError):
        store.put_bytes("../../outside.jpg", b"abc", "image/jpeg")


async def test_upload_persists_metadata_and_handles_idempotency(tmp_path: Path) -> None:
    candidate_id = uuid4()
    attempt_id = uuid4()
    event_id = uuid4()
    attempt = SimpleNamespace(id=attempt_id, candidate_user_id=candidate_id, status="IN_PROGRESS")
    event = SimpleNamespace(
        id=event_id, attempt_id=attempt_id, event_type="PHONE_LIKE_OBJECT", confidence=0.88
    )

    store = LocalPrivateEvidenceStorage(tmp_path)
    settings = Settings(app_env="test", evidence_storage_backend="local")

    # First upload succeeds
    db1 = _mock_db_with_scalars([attempt, event, None])
    res1 = await upload_event_evidence(
        db1,
        attempt_id=attempt_id,
        event_id=event_id,
        candidate_user_id=candidate_id,
        raw_bytes=_make_image_bytes("JPEG"),
        camera_source="LAPTOP",
        captured_at=datetime.now(UTC),
        storage=store,
        settings=settings,
    )
    assert res1.storage_status == "AVAILABLE"
    assert res1.duplicate is False
    assert res1.camera_source == "LAPTOP"
    added_obj = next(
        call.args[0]
        for call in db1.add.call_args_list
        if isinstance(call.args[0], EvidenceObject)
    )
    assert store.exists(added_obj.object_key)
    assert added_obj.sha256 == res1.sha256

    # Duplicate retry returns existing record without overwriting
    db2 = _mock_db_with_scalars([attempt, event, added_obj])
    res2 = await upload_event_evidence(
        db2,
        attempt_id=attempt_id,
        event_id=event_id,
        candidate_user_id=candidate_id,
        raw_bytes=_make_image_bytes("WEBP"),
        storage=store,
        settings=settings,
    )
    assert res2.duplicate is True
    assert res2.sha256 == res1.sha256


async def test_upload_rejects_cross_candidate_and_wrong_event(tmp_path: Path) -> None:
    store = LocalPrivateEvidenceStorage(tmp_path)
    settings = Settings(app_env="test", evidence_storage_backend="local")

    # Cross-candidate: attempt query returns None
    db_cross = _mock_db_with_scalars([None])
    with pytest.raises(AppError) as exc1:
        await upload_event_evidence(
            db_cross,
            attempt_id=uuid4(),
            event_id=uuid4(),
            candidate_user_id=uuid4(),
            raw_bytes=_make_image_bytes("JPEG"),
            storage=store,
            settings=settings,
        )
    assert exc1.value.status_code == 404

    # Ineligible event type
    aid = uuid4()
    uid = uuid4()
    db_bad_evt = _mock_db_with_scalars(
        [
            SimpleNamespace(id=aid, candidate_user_id=uid, status="IN_PROGRESS"),
            SimpleNamespace(
                id=uuid4(), attempt_id=aid, event_type="VISIBILITY_HIDDEN", confidence=None
            ),
        ]
    )
    with pytest.raises(AppError) as exc2:
        await upload_event_evidence(
            db_bad_evt,
            attempt_id=aid,
            event_id=uuid4(),
            candidate_user_id=uid,
            raw_bytes=_make_image_bytes("JPEG"),
            storage=store,
            settings=settings,
        )
    assert exc2.value.code == "EVENT_NOT_ELIGIBLE"


async def test_storage_failure_records_failed_and_db_failure_cleans_orphan(tmp_path: Path) -> None:
    uid = uuid4()
    aid = uuid4()
    eid = uuid4()
    attempt = SimpleNamespace(id=aid, candidate_user_id=uid, status="IN_PROGRESS")
    event = SimpleNamespace(id=eid, attempt_id=aid, event_type="PHONE_LIKE_OBJECT", confidence=0.81)
    settings = Settings(app_env="test", evidence_storage_backend="local")

    class FailingStore:
        def put_bytes(self, object_key: str, data: bytes, content_type: str) -> None:
            raise EvidenceStorageError("disk full")

        def get_bytes(self, object_key: str) -> bytes | None:
            return None

        def delete(self, object_key: str) -> None:
            return None

        def exists(self, object_key: str) -> bool:
            return False

    db_fail_store = _mock_db_with_scalars([attempt, event, None])
    with pytest.raises(AppError) as exc_store:
        await upload_event_evidence(
            db_fail_store,
            attempt_id=aid,
            event_id=eid,
            candidate_user_id=uid,
            raw_bytes=_make_image_bytes("JPEG"),
            storage=FailingStore(),
            settings=settings,
        )
    assert exc_store.value.status_code == 503
    failed_obj = db_fail_store.add.call_args.args[0]
    assert isinstance(failed_obj, EvidenceObject)
    assert failed_obj.storage_status == "FAILED"

    # Storage succeeds, DB commit fails -> orphan file deleted
    real_store = LocalPrivateEvidenceStorage(tmp_path)
    db_fail_commit = _mock_db_with_scalars([attempt, event, None])
    db_fail_commit.commit = AsyncMock(side_effect=RuntimeError("db down"))
    with pytest.raises(RuntimeError):
        await upload_event_evidence(
            db_fail_commit,
            attempt_id=aid,
            event_id=eid,
            candidate_user_id=uid,
            raw_bytes=_make_image_bytes("JPEG"),
            storage=real_store,
            settings=settings,
        )
    remaining_files = [
        fn
        for _, _, files in os.walk(tmp_path)
        for fn in files
        if fn.endswith(".jpg")
    ]
    assert remaining_files == []


async def test_staff_retrieval_blocks_deleted_or_expired_and_allows_valid(tmp_path: Path) -> None:
    store = LocalPrivateEvidenceStorage(tmp_path)
    settings = Settings(app_env="test", evidence_storage_backend="local")
    key = "attempts/a/e/snap.jpg"
    data = _make_image_bytes("JPEG")
    store.put_bytes(key, data, "image/jpeg")

    # Deleted evidence rejected
    deleted_rec = SimpleNamespace(
        id=uuid4(),
        attempt_id=uuid4(),
        object_key=key,
        content_type="image/jpeg",
        storage_status="AVAILABLE",
        deleted_at=datetime.now(UTC),
        retention_until=datetime.now(UTC) + timedelta(days=30),
    )
    with pytest.raises(AppError) as exc_del:
        await retrieve_staff_evidence(
            _mock_db_with_scalars([deleted_rec]),
            evidence_id=deleted_rec.id,
            staff_user_id=uuid4(),
            storage=store,
            settings=settings,
        )
    assert exc_del.value.status_code == 404

    # Expired evidence rejected
    expired_rec = SimpleNamespace(
        id=uuid4(),
        attempt_id=uuid4(),
        object_key=key,
        content_type="image/jpeg",
        storage_status="AVAILABLE",
        deleted_at=None,
        retention_until=datetime.now(UTC) - timedelta(minutes=1),
    )
    with pytest.raises(AppError) as exc_exp:
        await retrieve_staff_evidence(
            _mock_db_with_scalars([expired_rec]),
            evidence_id=expired_rec.id,
            staff_user_id=uuid4(),
            storage=store,
            settings=settings,
        )
    assert exc_exp.value.status_code == 410

    # Valid retrieval returns bytes & writes audit event
    valid_rec = SimpleNamespace(
        id=uuid4(),
        attempt_id=uuid4(),
        object_key=key,
        content_type="image/jpeg",
        storage_status="AVAILABLE",
        deleted_at=None,
        retention_until=datetime.now(UTC) + timedelta(days=30),
    )
    db_ok = _mock_db_with_scalars([valid_rec])
    out_bytes, out_ct = await retrieve_staff_evidence(
        db_ok,
        evidence_id=valid_rec.id,
        staff_user_id=uuid4(),
        storage=store,
        settings=settings,
    )
    assert out_bytes == data
    assert out_ct == "image/jpeg"
    assert db_ok.add.called


def test_candidate_cannot_retrieve_staff_evidence_route() -> None:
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
        resp = client.get(f"/api/v1/staff/evidence/{uuid4()}")
        assert resp.status_code == 403


def test_backward_compatible_historical_evidence_object_instantiation() -> None:
    legacy = EvidenceObject(
        attempt_id=uuid4(),
        object_key="legacy/path/img.jpg",
        sha256="a" * 64,
        content_type="image/jpeg",
        size_bytes=1234,
        retention_until=datetime.now(UTC) + timedelta(days=30),
    )
    assert legacy.event_id is None
    assert legacy.candidate_user_id is None
