"""Milestone 3 tests for institutions normalisation, search limits, review queue, and catalog."""

from unittest.mock import AsyncMock
from uuid import uuid4

from app.common.auth import AuthenticatedPrincipal, get_current_principal
from app.core.config import Settings
from app.db.session import get_db_session
from app.main import create_app
from app.modules.institutions.service import normalize_institution_name
from fastapi.testclient import TestClient


def test_normalize_institution_name() -> None:
    assert (
        normalize_institution_name("  Indian Institute of Technology, Delhi (IIT-D) ")
        == "indian institute of technology delhi iit d"
    )


def test_institution_search_enforces_limit_cap() -> None:
    settings = Settings(app_env="test", redis_url="")
    app = create_app(settings)
    app.dependency_overrides[get_db_session] = lambda: AsyncMock()

    with TestClient(app) as client:
        resp = client.get("/api/v1/institutions/search?q=delhi&limit=100")
        assert resp.status_code == 422


def test_candidate_cannot_import_institutions_or_create_subjects() -> None:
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

        imp_resp = client.post(
            "/api/v1/staff/institutions/imports",
            headers={"X-CSRF-Token": "csrf-tok"},
            json={
                "source_code": "AISHE",
                "records": [
                    {
                        "source_record_id": "U-0001",
                        "name": "Sample University",
                        "institution_type": "UNIVERSITY",
                        "state_code": "DL",
                    }
                ],
            },
        )
        assert imp_resp.status_code == 403

        subj_resp = client.post(
            "/api/v1/staff/subjects",
            headers={"X-CSRF-Token": "csrf-tok"},
            json={"code": "RUST_101", "name": "Rust Basics"},
        )
        assert subj_resp.status_code == 403


def test_staff_without_candidate_role_cannot_submit_unlisted_institution() -> None:
    settings = Settings(app_env="test", redis_url="")
    app = create_app(settings)
    app.dependency_overrides[get_current_principal] = lambda: AuthenticatedPrincipal(
        user_id=uuid4(),
        session_id=uuid4(),
        email="manager@example.edu",
        roles=frozenset({"EXAM_MANAGER"}),
        permissions=frozenset({"exam:manage"}),
    )
    app.dependency_overrides[get_db_session] = lambda: AsyncMock()

    with TestClient(app) as client:
        client.cookies.set(settings.csrf_cookie_name, "csrf-tok")
        resp = client.post(
            "/api/v1/institutions/review-requests",
            headers={"X-CSRF-Token": "csrf-tok"},
            json={"submitted_name": "New College", "state_code": "KA"},
        )
        assert resp.status_code == 403
