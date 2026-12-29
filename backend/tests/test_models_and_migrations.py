"""Milestone 1 tests for ORM metadata, schema separation, constraints, and seed definitions."""

import os

import pytest
from app.db.base import Base
from app.db.seed import DEFAULT_PERMISSIONS, DEFAULT_ROLES, SYNTHETIC_SUBJECTS, seed_foundation_data
from app.models import (  # noqa: F401
    AuditEvent,
    Institution,
    Permission,
    Role,
    RolePermission,
    Session,
    StaffProfile,
    StudentProfile,
    Subject,
    User,
    UserRole,
)
from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine


def test_metadata_registers_expected_schemas_and_tables() -> None:
    tables = Base.metadata.tables
    expected = {
        "app.roles",
        "app.permissions",
        "app.role_permissions",
        "app.users",
        "app.user_roles",
        "app.institutions",
        "app.student_profiles",
        "app.staff_profiles",
        "app.subjects",
        "private.sessions",
        "audit.audit_events",
    }
    assert expected.issubset(tables.keys())


def test_sessions_live_in_private_and_audit_events_in_audit() -> None:
    assert Session.__table__.schema == "private"
    assert AuditEvent.__table__.schema == "audit"


def test_seed_constants_cover_required_roles_and_subjects() -> None:
    role_codes = {code for code, _ in DEFAULT_ROLES}
    assert {"CANDIDATE", "QUESTION_AUTHOR", "PROCTOR", "EXAM_MANAGER", "SUPER_ADMIN"}.issubset(
        role_codes
    )
    assert "exam:manage" in DEFAULT_PERMISSIONS
    assert len(SYNTHETIC_SUBJECTS) >= 4


@pytest.mark.skipif(
    os.getenv("RUN_PG_TESTS") != "1",
    reason="Live PostgreSQL integration tests require RUN_PG_TESTS=1 and valid DB credentials.",
)
async def test_live_postgres_seed_is_idempotent() -> None:
    db_url = os.environ["DATABASE_URL"]
    engine = create_async_engine(db_url)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    try:
        async with factory() as session:
            await seed_foundation_data(session)
            await seed_foundation_data(session)
            role_count = await session.scalar(text("SELECT count(*) FROM app.roles"))
            assert role_count == len(DEFAULT_ROLES)
    finally:
        await engine.dispose()
