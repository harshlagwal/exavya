"""Tests for profile institution save/reload (GET /me, PATCH /me/profile), search, and import."""

import sys
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest
from app.common.auth import AuthenticatedPrincipal, get_current_principal
from app.core.config import Settings
from app.db.session import get_db_session
from app.main import create_app
from app.models import Institution, StudentProfile
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from scripts.import_institutions import (  # noqa: E402
    normalize_state_code,
    parse_institution_rows,
)


def _candidate_principal(user_id: object) -> AuthenticatedPrincipal:
    return AuthenticatedPrincipal(
        user_id=user_id,  # type: ignore[arg-type]
        session_id=uuid4(),
        email="student@example.edu",
        roles=frozenset({"CANDIDATE"}),
        permissions=frozenset(),
    )


def test_profile_save_and_get_me_return_institution_name() -> None:
    user_id = uuid4()
    inst_id = uuid4()
    inst = Institution(
        id=inst_id,
        canonical_name="Rayat Bahra University",
        normalised_name="rayat bahra university",
        institution_type="UNIVERSITY",
        state_code="PB",
        district="SAS Nagar",
        status="ACTIVE",
    )
    profile = StudentProfile(
        user_id=user_id,
        full_name="Test Student",
        institution_id=None,
        programme="B.Tech CSE",
    )

    mock_db = AsyncMock()
    # PATCH: fetch profile, fetch institution; GET /me: fetch profile, fetch institution
    mock_db.scalar.side_effect = [profile, inst, profile, inst]

    app = create_app(Settings(app_env="test", redis_url=""))
    app.dependency_overrides[get_current_principal] = lambda: _candidate_principal(user_id)
    app.dependency_overrides[get_db_session] = lambda: mock_db

    with TestClient(app) as client:
        client.cookies.set("__Host-assessment_csrf", "csrf-1")
        patch_resp = client.patch(
            "/api/v1/me/profile",
            headers={"X-CSRF-Token": "csrf-1"},
            json={"institution_id": str(inst_id), "full_name": "Test Student"},
        )
        assert patch_resp.status_code == 200
        body = patch_resp.json()
        assert body["institution_id"] == str(inst_id)
        assert body["institution_name"] == "Rayat Bahra University"
        assert profile.institution_id == inst_id

        # Simulate page reload -> GET /api/v1/me
        me_resp = client.get("/api/v1/me")
        assert me_resp.status_code == 200
        me_body = me_resp.json()
        assert me_body["institution_id"] == str(inst_id)
        assert me_body["institution_name"] == "Rayat Bahra University"


def test_profile_save_rejects_unknown_institution_id() -> None:
    user_id = uuid4()
    profile = StudentProfile(user_id=user_id, full_name="Test Student", institution_id=None)
    mock_db = AsyncMock()
    mock_db.scalar.side_effect = [profile, None]

    app = create_app(Settings(app_env="test", redis_url=""))
    app.dependency_overrides[get_current_principal] = lambda: _candidate_principal(user_id)
    app.dependency_overrides[get_db_session] = lambda: mock_db

    with TestClient(app) as client:
        client.cookies.set("__Host-assessment_csrf", "csrf-1")
        resp = client.patch(
            "/api/v1/me/profile",
            headers={"X-CSRF-Token": "csrf-1"},
            json={"institution_id": str(uuid4())},
        )
        assert resp.status_code == 400
        assert resp.json()["code"] == "INVALID_INSTITUTION"


def test_institution_search_returns_matching_rows() -> None:
    inst = Institution(
        id=uuid4(),
        canonical_name="Rayat Bahra University",
        normalised_name="rayat bahra university",
        institution_type="UNIVERSITY",
        state_code="PB",
        district="SAS Nagar",
        status="ACTIVE",
    )
    mock_result = MagicMock()
    mock_result.scalars.return_value.all.return_value = [inst]
    mock_db = AsyncMock()
    mock_db.execute.return_value = mock_result

    app = create_app(Settings(app_env="test", redis_url=""))
    app.dependency_overrides[get_db_session] = lambda: mock_db

    with TestClient(app) as client:
        resp = client.get("/api/v1/institutions/search?q=Rayat%20Bahra")
        assert resp.status_code == 200
        items = resp.json()["items"]
        assert len(items) == 1
        assert items[0]["canonical_name"] == "Rayat Bahra University"
        assert items[0]["state_code"] == "PB"
        assert items[0]["district"] == "SAS Nagar"


@pytest.mark.parametrize(
    ("raw_state", "expected"),
    [
        ("Punjab", "PB"),
        ("NCT of Delhi", "DL"),
        ("Karnataka", "KA"),
        ("pb", "PB"),
        ("Unknownland", None),
    ],
)
def test_normalize_state_code(raw_state: str, expected: str | None) -> None:
    assert normalize_state_code(raw_state) == expected


def test_import_parser_deduplicates_by_code_and_rejects_missing_code() -> None:
    raw_rows = [
        {
            "aishe code": "U-0709",
            "name": "Rayat Bahra University",
            "state": "Punjab",
            "district": "SAS Nagar",
        },
        {
            "aishe code": "U-0709",
            "name": "Rayat Bahra University Duplicate",
            "state": "Punjab",
            "district": "SAS Nagar",
        },
        {
            "aishe code": "",
            "name": "Missing Code College",
            "state": "Delhi",
            "district": "New Delhi",
        },
        {
            "aishe code": "C-99999",
            "name": "Bad State College",
            "state": "Mars",
            "district": "Olympus",
        },
    ]
    parsed, rejected = parse_institution_rows(
        raw_rows,
        default_type="UNIVERSITY",
        source_code="AISHE",
        source_date="2026-01-01",
    )
    assert len(parsed) == 1
    assert parsed[0].official_code == "U-0709"
    assert parsed[0].state_code == "PB"
    assert len(rejected) == 3


def test_profile_save_other_manual_institution_creates_pending_and_persists() -> None:
    user_id = uuid4()
    profile = StudentProfile(user_id=user_id, full_name="Test Student", institution_id=None)
    added: list[object] = []

    def _add(obj: object) -> None:
        if isinstance(obj, Institution) and getattr(obj, "id", None) is None:
            obj.id = uuid4()
        added.append(obj)

    mock_db = AsyncMock()
    mock_db.add = MagicMock(side_effect=_add)
    mock_db.scalar.side_effect = [profile, None]

    app = create_app(Settings(app_env="test", redis_url=""))
    app.dependency_overrides[get_current_principal] = lambda: _candidate_principal(user_id)
    app.dependency_overrides[get_db_session] = lambda: mock_db

    with TestClient(app) as client:
        client.cookies.set("__Host-assessment_csrf", "csrf-1")
        resp = client.patch(
            "/api/v1/me/profile",
            headers={"X-CSRF-Token": "csrf-1"},
            json={
                "other_institution_name": "My Local College",
                "other_institution_state": "pb",
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["institution_name"] == "My Local College"
        assert body["institution_id"] is not None
        assert profile.institution_id is not None

        inst_obj = next(o for o in added if isinstance(o, Institution))
        assert inst_obj.status == "PENDING_VERIFICATION"
        assert inst_obj.state_code == "PB"

