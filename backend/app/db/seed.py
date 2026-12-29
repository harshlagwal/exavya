"""Idempotent synthetic seed data for local development and integration tests."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Institution, Permission, Role, RolePermission, Subject

DEFAULT_ROLES: tuple[tuple[str, str], ...] = (
    ("CANDIDATE", "Candidate"),
    ("QUESTION_AUTHOR", "Question Author"),
    ("PROCTOR", "Proctoring Reviewer"),
    ("EXAM_MANAGER", "Exam Manager"),
    ("SUPER_ADMIN", "Super Administrator"),
    ("SUPPORT_READONLY", "Support (Read-Only)"),
)

DEFAULT_PERMISSIONS: tuple[str, ...] = (
    "exam:manage",
    "exam:reports:read",
    "exam:reports:publish",
    "exam:appeals:review",
    "question:write",
    "candidate:read",
    "proctoring:review",
    "result:release",
    "role:assign",
)

ROLE_PERMISSION_MAP: dict[str, tuple[str, ...]] = {
    "QUESTION_AUTHOR": ("question:write",),
    "PROCTOR": (
        "candidate:read",
        "exam:reports:read",
        "exam:reports:publish",
        "exam:appeals:review",
        "proctoring:review",
    ),
    "EXAM_MANAGER": ("exam:manage", "question:write", "candidate:read", "result:release"),
    "SUPER_ADMIN": DEFAULT_PERMISSIONS,
    "SUPPORT_READONLY": ("candidate:read", "exam:reports:read"),
}

SYNTHETIC_SUBJECTS: tuple[tuple[str, str, str], ...] = (
    ("CS_FUND", "Computer Science Fundamentals", "Core OS, architecture, and data structures"),
    ("JAVA_CORE", "Java Programming", "Core Java, OOP, collections, and concurrency"),
    ("PYTHON_CORE", "Python Programming", "Python syntax, data structures, and standard library"),
    ("DBMS_SQL", "Database Management Systems", "Relational modeling, SQL, and transactions"),
)

SYNTHETIC_INSTITUTIONS: tuple[tuple[str, str, str, str], ...] = (
    (
        "Sample Institute of Technology, Delhi",
        "sample institute of technology delhi",
        "INSTITUTE",
        "DL",
    ),
    (
        "Synthetic State Engineering University, Karnataka",
        "synthetic state engineering university karnataka",
        "UNIVERSITY",
        "KA",
    ),
)


async def seed_foundation_data(session: AsyncSession) -> None:
    """Insert baseline roles, permissions, synthetic subjects, and sample institutions."""
    role_by_code: dict[str, Role] = {}
    for code, display_name in DEFAULT_ROLES:
        existing = await session.scalar(select(Role).where(Role.code == code))
        if existing is None:
            existing = Role(code=code, display_name=display_name)
            session.add(existing)
            await session.flush()
        role_by_code[code] = existing

    perm_by_code: dict[str, Permission] = {}
    for code in DEFAULT_PERMISSIONS:
        existing_perm = await session.scalar(select(Permission).where(Permission.code == code))
        if existing_perm is None:
            existing_perm = Permission(code=code)
            session.add(existing_perm)
            await session.flush()
        perm_by_code[code] = existing_perm

    for role_code, perm_codes in ROLE_PERMISSION_MAP.items():
        role = role_by_code[role_code]
        for perm_code in perm_codes:
            perm = perm_by_code[perm_code]
            exists = await session.scalar(
                select(RolePermission).where(
                    RolePermission.role_id == role.id,
                    RolePermission.permission_id == perm.id,
                )
            )
            if exists is None:
                session.add(RolePermission(role_id=role.id, permission_id=perm.id))

    for code, name, description in SYNTHETIC_SUBJECTS:
        existing_subj = await session.scalar(select(Subject).where(Subject.code == code))
        if existing_subj is None:
            session.add(Subject(code=code, name=name, description=description))

    for canonical_name, normalised_name, inst_type, state_code in SYNTHETIC_INSTITUTIONS:
        existing_inst = await session.scalar(
            select(Institution).where(Institution.normalised_name == normalised_name)
        )
        if existing_inst is None:
            session.add(
                Institution(
                    canonical_name=canonical_name,
                    normalised_name=normalised_name,
                    institution_type=inst_type,
                    state_code=state_code,
                    status="ACTIVE",
                )
            )

    await session.commit()
