"""Identity, RBAC, profile, and session models."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    SmallInteger,
    String,
    func,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, uuid_pk


class Role(Base):
    """Named access role (e.g. CANDIDATE, PROCTOR, SUPER_ADMIN)."""

    __tablename__ = "roles"
    __table_args__ = {"schema": "app"}

    id: Mapped[UUID] = uuid_pk()
    code: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)


class Permission(Base):
    """Granular capability permission (e.g. exam:manage, proctoring:review)."""

    __tablename__ = "permissions"
    __table_args__ = {"schema": "app"}

    id: Mapped[UUID] = uuid_pk()
    code: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)


class RolePermission(Base):
    """Many-to-many mapping between roles and permissions."""

    __tablename__ = "role_permissions"
    __table_args__ = {"schema": "app"}

    role_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.roles.id", ondelete="CASCADE"),
        primary_key=True,
    )
    permission_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.permissions.id", ondelete="CASCADE"),
        primary_key=True,
    )


class User(Base, TimestampMixin):
    """Shared authentication principal for candidates and staff."""

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "account_status IN ('PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'DELETED')",
            name="account_status_valid",
        ),
        {"schema": "app"},
    )

    id: Mapped[UUID] = uuid_pk()
    email_normalized: Mapped[str] = mapped_column(String(320), nullable=False, unique=True)
    password_hash: Mapped[str] = mapped_column(String(512), nullable=False)
    account_status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        server_default="PENDING_VERIFICATION",
    )
    email_verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class UserRole(Base):
    """Explicit server-assigned role grants."""

    __tablename__ = "user_roles"
    __table_args__ = {"schema": "app"}

    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    role_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.roles.id", ondelete="CASCADE"),
        primary_key=True,
    )
    assigned_by: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="SET NULL"),
        nullable=True,
    )
    assigned_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )


class StudentProfile(Base, TimestampMixin):
    """Candidate-specific profile linked to an institution."""

    __tablename__ = "student_profiles"
    __table_args__ = (
        CheckConstraint(
            "study_year IS NULL OR study_year BETWEEN 1 AND 10",
            name="study_year_range",
        ),
        CheckConstraint("semester IS NULL OR semester BETWEEN 1 AND 20", name="semester_range"),
        {"schema": "app"},
    )

    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    institution_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.institutions.id", ondelete="SET NULL"),
        nullable=True,
    )
    programme: Mapped[str | None] = mapped_column(String(120), nullable=True)
    study_year: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    semester: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)


class StaffProfile(Base, TimestampMixin):
    """Staff profile for Assessment Operations Console users."""

    __tablename__ = "staff_profiles"
    __table_args__ = (
        CheckConstraint(
            "staff_status IN ('INVITED', 'ACTIVE', 'SUSPENDED')",
            name="staff_status_valid",
        ),
        {"schema": "app"},
    )

    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    display_name: Mapped[str] = mapped_column(String(200), nullable=False)
    staff_status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        server_default="INVITED",
    )


class Session(Base):
    """Opaque server-side session stored in the restricted private schema."""

    __tablename__ = "sessions"
    __table_args__ = (
        CheckConstraint("expires_at > created_at", name="expires_after_created"),
        Index("ix_sessions_user_id_expires_at", "user_id", "expires_at"),
        {"schema": "private"},
    )

    id: Mapped[UUID] = uuid_pk()
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("app.users.id", ondelete="CASCADE"),
        nullable=False,
    )
    token_hash: Mapped[str] = mapped_column(String(128), nullable=False, unique=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    user_agent_summary: Mapped[str | None] = mapped_column(String(256), nullable=True)
