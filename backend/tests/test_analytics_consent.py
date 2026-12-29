"""Tests ensuring /api/v1/analytics/visit enforces explicit analytics consent."""

from __future__ import annotations

from collections.abc import AsyncIterator
from unittest.mock import MagicMock

import pytest
from httpx import ASGITransport, AsyncClient

from app.db.session import get_db_session
from app.main import create_app


class _FakeSession:
    def __init__(self) -> None:
        self.added: list[object] = []
        self.commits: int = 0

    def add(self, obj: object) -> None:
        self.added.append(obj)

    async def commit(self) -> None:
        self.commits += 1


@pytest.mark.asyncio
async def test_visit_skipped_without_consent_header() -> None:
    app = create_app()
    fake_db = _FakeSession()

    async def _override_db() -> AsyncIterator[_FakeSession]:
        yield fake_db

    app.dependency_overrides[get_db_session] = _override_db
    # Bypass Redis rate limiter in unit test
    app.state.redis_client = None
    _ = MagicMock()

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        resp = await client.post(
            "/api/v1/analytics/visit",
            json={"visitor_id": "abc12345", "role_scope": "PUBLIC", "path": "/"},
        )
    assert resp.status_code == 201
    assert resp.json() == {"ok": False, "skipped": True}
    assert len(fake_db.added) == 0
    assert fake_db.commits == 0


@pytest.mark.asyncio
async def test_visit_skipped_when_consent_rejected() -> None:
    app = create_app()
    fake_db = _FakeSession()

    async def _override_db() -> AsyncIterator[_FakeSession]:
        yield fake_db

    app.dependency_overrides[get_db_session] = _override_db
    app.state.redis_client = None

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        resp = await client.post(
            "/api/v1/analytics/visit",
            headers={"X-Exavya-Analytics-Consent": "rejected"},
            json={"visitor_id": "abc12345", "role_scope": "PUBLIC", "path": "/privacy"},
        )
    assert resp.status_code == 201
    assert resp.json() == {"ok": False, "skipped": True}
    assert len(fake_db.added) == 0


@pytest.mark.asyncio
async def test_visit_recorded_when_consent_granted() -> None:
    app = create_app()
    fake_db = _FakeSession()

    async def _override_db() -> AsyncIterator[_FakeSession]:
        yield fake_db

    app.dependency_overrides[get_db_session] = _override_db
    app.state.redis_client = None

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        resp = await client.post(
            "/api/v1/analytics/visit",
            headers={"X-Exavya-Analytics-Consent": "granted"},
            json={"visitor_id": "abc12345", "role_scope": "PUBLIC", "path": "/"},
        )
    assert resp.status_code == 201
    assert resp.json() == {"ok": True}
    assert len(fake_db.added) == 1
    assert fake_db.commits == 1
