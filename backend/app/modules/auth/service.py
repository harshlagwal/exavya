"""Authentication, session management, OTP flows, staff invitations, and hardened TOTP MFA."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import status
from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError
from app.core.security import (
    build_totp_uri,
    decrypt_mfa_secret,
    encrypt_mfa_secret,
    generate_email_otp,
    generate_opaque_token,
    generate_recovery_codes,
    generate_totp_secret,
    hash_email_otp,
    hash_ip_address,
    hash_password,
    hash_recovery_code,
    hash_token,
    normalize_email,
    verify_email_otp_hash,
    verify_password,
    verify_totp_step,
)
from app.models import (
    Assessment,
    AssessmentAssignment,
    AuditEvent,
    CandidateNotification,
    EmailOtp,
    EmailToken,
    Institution,
    InstitutionReviewRequest,
    MfaFactor,
    MfaRecoveryCode,
    Role,
    Session,
    StaffInvitation,
    StaffProfile,
    StudentProfile,
    User,
    UserRole,
)
from app.modules.auth.schemas import (
    AcceptStaffInviteRequest,
    CandidateRegisterRequest,
    CompleteCandidateSignupRequest,
    CompletePasswordResetRequest,
    LoginRequest,
    OtpPurpose,
    PasswordResetRequest,
    StaffInviteRequest,
    StaffLoginRequest,
    StaffMfaReenrollRequest,
    VerifyStaffMfaRequest,
)

ALLOWED_STAFF_ROLES = frozenset(
    {"QUESTION_AUTHOR", "PROCTOR", "EXAM_MANAGER", "SUPER_ADMIN", "SUPPORT_READONLY"}
)

OTP_TTL_MINUTES = 10
OTP_RESEND_COOLDOWN_SECONDS = 60
OTP_MAX_ATTEMPTS = 5
SETUP_TOKEN_TTL_MINUTES = 15
MFA_MAX_FAILED_ATTEMPTS = 5
MFA_LOCKOUT_MINUTES = 15
RECOVERY_CODE_COUNT = 8


@dataclass(frozen=True, slots=True)
class SessionTokens:
    """Raw session and CSRF tokens returned only to set secure cookies."""

    session_token: str
    csrf_token: str
    max_age_seconds: int


async def _record_audit(
    db: AsyncSession,
    *,
    actor_user_id: UUID | None,
    action: str,
    target_type: str,
    target_id: str | None = None,
    request_id: str | None = None,
) -> None:
    db.add(
        AuditEvent(
            actor_user_id=actor_user_id,
            action=action,
            target_type=target_type,
            target_id=target_id,
            request_id=request_id,
        )
    )


async def _is_staff_or_admin_user(db: AsyncSession, user_id: UUID) -> bool:
    """Return True if user has a StaffProfile or any non-CANDIDATE role."""
    staff_profile = await db.scalar(select(StaffProfile).where(StaffProfile.user_id == user_id))
    if staff_profile is not None:
        return True
    role_codes = (
        await db.execute(
            select(Role.code)
            .join(UserRole, UserRole.role_id == Role.id)
            .where(UserRole.user_id == user_id)
        )
    ).scalars().all()
    return any(code != "CANDIDATE" for code in role_codes)


async def _provision_candidate_account(
    db: AsyncSession,
    *,
    email_norm: str,
    full_name: str,
    password: str,
    institution_id: UUID | None,
    other_institution_name: str | None = None,
    other_institution_state: str | None = None,
    programme: str | None,
    study_year: int | None,
    semester: int | None,
    verified_now: bool,
    settings: Settings,
    request_id: str | None,
) -> User:
    if institution_id is not None:
        inst = await db.scalar(select(Institution).where(Institution.id == institution_id))
        if inst is None:
            raise AppError(
                code="INVALID_INSTITUTION",
                message="Selected institution was not found.",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

    candidate_role = await db.scalar(select(Role).where(Role.code == "CANDIDATE"))
    if candidate_role is None:
        raise AppError(
            code="SYSTEM_NOT_INITIALIZED",
            message="Candidate role is not configured.",
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    now = datetime.now(UTC)
    user = User(
        email_normalized=email_norm,
        password_hash=hash_password(password, settings),
        account_status="ACTIVE" if verified_now else "PENDING_VERIFICATION",
        email_verified_at=now if verified_now else None,
    )
    db.add(user)
    await db.flush()

    resolved_institution_id = institution_id
    if resolved_institution_id is None and other_institution_name and other_institution_state:
        from app.modules.institutions.service import normalize_institution_name

        clean_name = other_institution_name.strip()
        clean_state = other_institution_state.strip().upper()
        norm_name = normalize_institution_name(clean_name)
        if not norm_name:
            raise AppError(
                code="INVALID_INSTITUTION",
                message="Please enter a valid institution name.",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        existing_inst = await db.scalar(
            select(Institution).where(
                Institution.normalised_name == norm_name,
                Institution.state_code == clean_state,
            )
        )
        if existing_inst is None:
            existing_inst = Institution(
                canonical_name=clean_name,
                normalised_name=norm_name,
                institution_type="OTHER",
                state_code=clean_state,
                status="PENDING_VERIFICATION",
            )
            db.add(existing_inst)
            await db.flush()
            db.add(
                InstitutionReviewRequest(
                    candidate_user_id=user.id,
                    submitted_name=clean_name,
                    state_code=clean_state,
                    status="PENDING",
                )
            )
        resolved_institution_id = existing_inst.id

    db.add(UserRole(user_id=user.id, role_id=candidate_role.id))
    db.add(
        StudentProfile(
            user_id=user.id,
            full_name=full_name.strip(),
            institution_id=resolved_institution_id,
            programme=programme.strip() if programme else None,
            study_year=study_year,
            semester=semester,
        )
    )
    db.add(
        CandidateNotification(
            user_id=user.id,
            category="SYSTEM",
            title="Welcome to Exavya",
            body=(
                "Your candidate portal is active. Review your assigned assessments and run "
                "a quick camera/microphone readiness check before exam day."
            ),
            action_url="/candidate/assessments",
        )
    )
    baseline_assessments = (
        await db.scalars(
            select(Assessment).where(
                Assessment.status == "PUBLISHED",
                Assessment.title.in_(
                    [
                        "CS Fundamentals — Readiness & Baseline Assessment",
                        "DBMS & SQL Integrity Mock Assessment",
                    ]
                ),
            )
        )
    ).all()
    for assessment in baseline_assessments:
        db.add(
            AssessmentAssignment(
                assessment_id=assessment.id,
                candidate_user_id=user.id,
                institution_id=None,
                opens_at=now - timedelta(hours=1),
                closes_at=now + timedelta(days=90),
                attempt_limit=3,
                status="PUBLISHED",
            )
        )
    await _record_audit(
        db,
        actor_user_id=user.id,
        action="CANDIDATE_REGISTERED",
        target_type="user",
        target_id=str(user.id),
        request_id=request_id,
    )
    return user


# ============================================================
# Task 1: Keyed-Hash Email OTP (Signup & Candidate Password Reset)
# ============================================================


async def request_email_otp(
    db: AsyncSession,
    *,
    email: str,
    purpose: OtpPurpose,
    client_ip: str,
    settings: Settings,
    request_id: str | None = None,
) -> tuple[str, str] | None:
    """Create a fresh 6-digit OTP if eligible; always silent to caller (no enumeration).

    Returns (recipient_email, raw_otp) for background delivery, or None if ineligible.
    Never leaks whether an account exists. Invalidates any previous unconsumed OTP.
    """
    email_norm = normalize_email(email)
    now = datetime.now(UTC)

    # Check 60s resend cooldown on the latest OTP for (email, purpose)
    latest = await db.scalar(
        select(EmailOtp)
        .where(
            EmailOtp.email_normalized == email_norm,
            EmailOtp.purpose == purpose,
        )
        .order_by(EmailOtp.created_at.desc())
        .limit(1)
    )
    if latest is not None and latest.resend_available_at > now:
        # Silently swallow within cooldown so timing/status cannot be used for enumeration
        return None

    existing_user = await db.scalar(select(User).where(User.email_normalized == email_norm))

    if purpose == "SIGNUP":
        if existing_user is not None:
            return None
    elif purpose == "PASSWORD_RESET":
        if existing_user is None or existing_user.account_status != "ACTIVE":
            return None
        # OTP password reset is STRICTLY for CANDIDATE accounts only — never staff or admin
        if await _is_staff_or_admin_user(db, existing_user.id):
            return None

    # Invalidate any prior unconsumed OTPs for the same (email, purpose)
    await db.execute(
        update(EmailOtp)
        .where(
            EmailOtp.email_normalized == email_norm,
            EmailOtp.purpose == purpose,
            EmailOtp.consumed_at.is_(None),
        )
        .values(consumed_at=now)
    )

    raw_otp = generate_email_otp()
    db.add(
        EmailOtp(
            email_normalized=email_norm,
            purpose=purpose,
            otp_hash=hash_email_otp(email_norm, purpose, raw_otp, settings),
            attempts=0,
            expires_at=now + timedelta(minutes=OTP_TTL_MINUTES),
            resend_available_at=now + timedelta(seconds=OTP_RESEND_COOLDOWN_SECONDS),
            request_ip_hash=hash_ip_address(client_ip, settings),
        )
    )
    await _record_audit(
        db,
        actor_user_id=existing_user.id if existing_user else None,
        action=f"EMAIL_OTP_REQUESTED_{purpose}",
        target_type="email_otp",
        target_id=hash_token(email_norm)[:16],
        request_id=request_id,
    )
    await db.commit()
    return email_norm, raw_otp


async def verify_email_otp(
    db: AsyncSession,
    *,
    email: str,
    purpose: OtpPurpose,
    otp: str,
    settings: Settings,
    request_id: str | None = None,
) -> tuple[str, int]:
    """Verify a 6-digit OTP and issue a single-use setup token bound to (email, purpose)."""
    email_norm = normalize_email(email)
    now = datetime.now(UTC)

    otp_row = await db.scalar(
        select(EmailOtp)
        .where(
            EmailOtp.email_normalized == email_norm,
            EmailOtp.purpose == purpose,
            EmailOtp.consumed_at.is_(None),
        )
        .order_by(EmailOtp.created_at.desc())
        .limit(1)
    )
    if otp_row is None or otp_row.expires_at <= now or otp_row.attempts >= OTP_MAX_ATTEMPTS:
        raise AppError(
            code="INVALID_OR_EXPIRED_OTP",
            message="Verification code is invalid or has expired.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    if not verify_email_otp_hash(email_norm, purpose, otp, otp_row.otp_hash, settings):
        otp_row.attempts += 1
        if otp_row.attempts >= OTP_MAX_ATTEMPTS:
            otp_row.consumed_at = now
        await db.commit()
        raise AppError(
            code="INVALID_OR_EXPIRED_OTP",
            message="Verification code is invalid or has expired.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    raw_setup_token = generate_opaque_token(32)
    otp_row.consumed_at = now
    otp_row.setup_token_hash = hash_token(raw_setup_token)
    otp_row.setup_token_expires_at = now + timedelta(minutes=SETUP_TOKEN_TTL_MINUTES)

    await _record_audit(
        db,
        actor_user_id=None,
        action=f"EMAIL_OTP_VERIFIED_{purpose}",
        target_type="email_otp",
        target_id=str(otp_row.id),
        request_id=request_id,
    )
    await db.commit()
    return raw_setup_token, SETUP_TOKEN_TTL_MINUTES * 60


async def _consume_setup_token(
    db: AsyncSession,
    *,
    email_norm: str,
    purpose: OtpPurpose,
    raw_setup_token: str,
) -> EmailOtp:
    now = datetime.now(UTC)
    row = await db.scalar(
        select(EmailOtp).where(
            EmailOtp.setup_token_hash == hash_token(raw_setup_token),
            EmailOtp.email_normalized == email_norm,
            EmailOtp.purpose == purpose,
        )
    )
    if (
        row is None
        or row.setup_token_used_at is not None
        or row.setup_token_expires_at is None
        or row.setup_token_expires_at <= now
    ):
        raise AppError(
            code="INVALID_OR_EXPIRED_SETUP_TOKEN",
            message="Verification session is invalid or has expired. Please request a new code.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    row.setup_token_used_at = now
    return row


async def complete_candidate_signup(
    db: AsyncSession,
    payload: CompleteCandidateSignupRequest,
    settings: Settings,
    *,
    request_id: str | None = None,
) -> User:
    """Create an active, verified candidate account after OTP verification."""
    if not payload.consent_accepted:
        raise AppError(
            code="CONSENT_REQUIRED",
            message="Please accept the Privacy Policy and Terms of Service to continue.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    email_norm = normalize_email(payload.email)
    await _consume_setup_token(
        db,
        email_norm=email_norm,
        purpose="SIGNUP",
        raw_setup_token=payload.setup_token,
    )

    existing = await db.scalar(select(User).where(User.email_normalized == email_norm))
    if existing is not None:
        await db.commit()
        raise AppError(
            code="SIGNUP_UNAVAILABLE",
            message="Unable to complete signup for this email. Try signing in or resetting.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    user = await _provision_candidate_account(
        db,
        email_norm=email_norm,
        full_name=payload.full_name,
        password=payload.password,
        institution_id=payload.institution_id,
        other_institution_name=payload.other_institution_name,
        other_institution_state=payload.other_institution_state,
        programme=payload.programme,
        study_year=payload.study_year,
        semester=payload.semester,
        verified_now=True,
        settings=settings,
        request_id=request_id,
    )
    await db.commit()
    return user


async def complete_candidate_password_reset(
    db: AsyncSession,
    payload: CompletePasswordResetRequest,
    settings: Settings,
    *,
    request_id: str | None = None,
) -> None:
    """Reset password for a CANDIDATE account using a verified OTP setup token."""
    email_norm = normalize_email(payload.email)
    await _consume_setup_token(
        db,
        email_norm=email_norm,
        purpose="PASSWORD_RESET",
        raw_setup_token=payload.setup_token,
    )

    user = await db.scalar(select(User).where(User.email_normalized == email_norm))
    if user is None or user.account_status != "ACTIVE":
        await db.commit()
        raise AppError(
            code="INVALID_OR_EXPIRED_SETUP_TOKEN",
            message="Verification session is invalid or has expired. Please request a new code.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    if await _is_staff_or_admin_user(db, user.id):
        await db.commit()
        raise AppError(
            code="FORBIDDEN",
            message="Password reset via email OTP is available for candidate accounts only.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    now = datetime.now(UTC)
    user.password_hash = hash_password(payload.new_password, settings)
    await db.execute(
        update(Session)
        .where(Session.user_id == user.id, Session.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    await _record_audit(
        db,
        actor_user_id=user.id,
        action="PASSWORD_RESET_COMPLETED",
        target_type="user",
        target_id=str(user.id),
        request_id=request_id,
    )
    await db.commit()


# Legacy helper retained only for internal compatibility tests; HTTP route is disabled.
async def register_candidate(
    db: AsyncSession,
    payload: CandidateRegisterRequest,
    settings: Settings,
    *,
    request_id: str | None = None,
) -> tuple[User, str]:
    """Deprecated direct candidate registration (HTTP endpoint returns 410 Gone)."""
    email_norm = normalize_email(payload.email)
    existing = await db.scalar(select(User).where(User.email_normalized == email_norm))
    if existing is not None:
        raise AppError(
            code="EMAIL_ALREADY_REGISTERED",
            message="An account with this email already exists.",
            status_code=status.HTTP_409_CONFLICT,
        )
    user = await _provision_candidate_account(
        db,
        email_norm=email_norm,
        full_name=payload.full_name,
        password=payload.password,
        institution_id=payload.institution_id,
        other_institution_name=payload.other_institution_name,
        other_institution_state=payload.other_institution_state,
        programme=payload.programme,
        study_year=payload.study_year,
        semester=payload.semester,
        verified_now=False,
        settings=settings,
        request_id=request_id,
    )
    raw_token = generate_opaque_token()
    db.add(
        EmailToken(
            user_id=user.id,
            token_hash=hash_token(raw_token),
            purpose="EMAIL_VERIFICATION",
            expires_at=datetime.now(UTC) + timedelta(hours=24),
        )
    )
    await db.commit()
    return user, raw_token


async def verify_candidate_email(
    db: AsyncSession,
    raw_token: str,
    *,
    request_id: str | None = None,
) -> None:
    """Verify a legacy candidate email token and activate the account."""
    now = datetime.now(UTC)
    token_row = await db.scalar(
        select(EmailToken).where(
            EmailToken.token_hash == hash_token(raw_token),
            EmailToken.purpose == "EMAIL_VERIFICATION",
        )
    )
    if token_row is None or token_row.used_at is not None or token_row.expires_at <= now:
        raise AppError(
            code="INVALID_OR_EXPIRED_TOKEN",
            message="Verification token is invalid or has expired.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    user = await db.scalar(select(User).where(User.id == token_row.user_id))
    if user is None:
        raise AppError(
            code="INVALID_OR_EXPIRED_TOKEN",
            message="Verification token is invalid or has expired.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    token_row.used_at = now
    user.email_verified_at = now
    if user.account_status == "PENDING_VERIFICATION":
        user.account_status = "ACTIVE"

    await _record_audit(
        db,
        actor_user_id=user.id,
        action="EMAIL_VERIFIED",
        target_type="user",
        target_id=str(user.id),
        request_id=request_id,
    )
    await db.commit()


# ============================================================
# Sessions & Candidate Login
# ============================================================


async def _create_session(
    db: AsyncSession,
    *,
    user_id: UUID,
    ttl_seconds: int,
    user_agent: str | None,
    prior_session_token: str | None,
) -> SessionTokens:
    now = datetime.now(UTC)
    if prior_session_token:
        await db.execute(
            update(Session)
            .where(
                Session.token_hash == hash_token(prior_session_token),
                Session.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )

    raw_session = generate_opaque_token(32)
    raw_csrf = generate_opaque_token(24)
    db.add(
        Session(
            user_id=user_id,
            token_hash=hash_token(raw_session),
            expires_at=now + timedelta(seconds=ttl_seconds),
            user_agent_summary=(user_agent or "")[:256] or None,
        )
    )
    return SessionTokens(
        session_token=raw_session,
        csrf_token=raw_csrf,
        max_age_seconds=ttl_seconds,
    )


async def login_candidate(
    db: AsyncSession,
    payload: LoginRequest,
    settings: Settings,
    *,
    user_agent: str | None = None,
    prior_session_token: str | None = None,
    request_id: str | None = None,
) -> SessionTokens:
    """Authenticate a candidate and issue an opaque session."""
    email_norm = normalize_email(payload.email)
    user = await db.scalar(select(User).where(User.email_normalized == email_norm))

    if user is None:
        raise AppError(
            code="INVALID_CREDENTIALS",
            message="Invalid email or password.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    valid, needs_rehash = verify_password(payload.password, user.password_hash, settings)
    if not valid:
        raise AppError(
            code="INVALID_CREDENTIALS",
            message="Invalid email or password.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    if user.account_status != "ACTIVE":
        raise AppError(
            code="ACCOUNT_NOT_ACTIVE",
            message="Account is not active. Please verify your email or contact support.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    if await _is_staff_or_admin_user(db, user.id):
        raise AppError(
            code="FORBIDDEN",
            message="Please use the Staff Sign In portal for staff or admin accounts.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    if needs_rehash:
        user.password_hash = hash_password(payload.password, settings)

    tokens = await _create_session(
        db,
        user_id=user.id,
        ttl_seconds=settings.session_absolute_timeout_seconds,
        user_agent=user_agent,
        prior_session_token=prior_session_token,
    )
    await _record_audit(
        db,
        actor_user_id=user.id,
        action="CANDIDATE_LOGIN",
        target_type="user",
        target_id=str(user.id),
        request_id=request_id,
    )
    await db.commit()
    return tokens


# ============================================================
# Task 2: Hardened Staff TOTP MFA, Re-Enrolment & Recovery Codes
# ============================================================


async def create_staff_invitation(
    db: AsyncSession,
    payload: StaffInviteRequest,
    *,
    invited_by: UUID,
    request_id: str | None = None,
) -> tuple[StaffInvitation, str]:
    """Create a single-use staff invitation for authorised roles."""
    requested_roles = set(payload.roles)
    if not requested_roles.issubset(ALLOWED_STAFF_ROLES):
        raise AppError(
            code="INVALID_ROLE_BUNDLE",
            message="One or more requested roles are not valid staff roles.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    email_norm = normalize_email(payload.email)
    existing_user = await db.scalar(select(User).where(User.email_normalized == email_norm))
    if existing_user is not None:
        raise AppError(
            code="USER_ALREADY_EXISTS",
            message="A user with this email already exists.",
            status_code=status.HTTP_409_CONFLICT,
        )

    raw_token = generate_opaque_token(32)
    now = datetime.now(UTC)
    invitation = StaffInvitation(
        email_normalized=email_norm,
        token_hash=hash_token(raw_token),
        role_bundle=sorted(requested_roles),
        created_by=invited_by,
        expires_at=now + timedelta(hours=48),
    )
    db.add(invitation)
    await db.flush()

    await _record_audit(
        db,
        actor_user_id=invited_by,
        action="STAFF_INVITATION_CREATED",
        target_type="staff_invitation",
        target_id=str(invitation.id),
        request_id=request_id,
    )
    await db.commit()
    return invitation, raw_token


async def accept_staff_invitation(
    db: AsyncSession,
    payload: AcceptStaffInviteRequest,
    settings: Settings,
    *,
    request_id: str | None = None,
) -> tuple[User, str]:
    """Accept a staff invitation, set credentials, assign roles, and enroll TOTP MFA."""
    now = datetime.now(UTC)
    invitation = await db.scalar(
        select(StaffInvitation).where(StaffInvitation.token_hash == hash_token(payload.token))
    )
    if (
        invitation is None
        or invitation.accepted_at is not None
        or invitation.expires_at <= now
    ):
        raise AppError(
            code="INVALID_OR_EXPIRED_INVITATION",
            message="Invitation is invalid or has expired.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    role_objs = (
        await db.execute(select(Role).where(Role.code.in_(invitation.role_bundle)))
    ).scalars().all()
    if len(role_objs) != len(set(invitation.role_bundle)):
        raise AppError(
            code="ROLE_NOT_FOUND",
            message="One or more invited roles do not exist.",
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    user = User(
        email_normalized=invitation.email_normalized,
        password_hash=hash_password(payload.password, settings),
        account_status="ACTIVE",
        email_verified_at=now,
    )
    db.add(user)
    await db.flush()

    for role_obj in role_objs:
        db.add(UserRole(user_id=user.id, role_id=role_obj.id, assigned_by=invitation.created_by))

    db.add(
        StaffProfile(
            user_id=user.id,
            display_name=payload.display_name.strip(),
            staff_status="ACTIVE",
        )
    )

    secret_b32 = generate_totp_secret()
    db.add(
        MfaFactor(
            user_id=user.id,
            factor_type="TOTP",
            encrypted_secret=encrypt_mfa_secret(secret_b32, settings),
        )
    )
    invitation.accepted_at = now

    await _record_audit(
        db,
        actor_user_id=user.id,
        action="STAFF_INVITATION_ACCEPTED",
        target_type="user",
        target_id=str(user.id),
        request_id=request_id,
    )
    await db.commit()

    totp_uri = build_totp_uri(secret_b32, user.email_normalized, issuer="Exavya")
    return user, totp_uri


async def reenroll_staff_mfa(
    db: AsyncSession,
    payload: StaffMfaReenrollRequest,
    settings: Settings,
    *,
    request_id: str | None = None,
) -> tuple[User, str]:
    """Redeem a single-use STAFF_MFA_RESET token to re-enrol TOTP for the same staff user."""
    now = datetime.now(UTC)
    email_norm = normalize_email(payload.email)
    token_row = await db.scalar(
        select(EmailToken).where(
            EmailToken.token_hash == hash_token(payload.token),
            EmailToken.purpose == "STAFF_MFA_RESET",
        )
    )
    if token_row is None or token_row.used_at is not None or token_row.expires_at <= now:
        raise AppError(
            code="INVALID_OR_EXPIRED_TOKEN",
            message="Re-enrolment link is invalid or has expired.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    user = await db.scalar(select(User).where(User.id == token_row.user_id))
    if user is None or user.email_normalized != email_norm:
        raise AppError(
            code="INVALID_OR_EXPIRED_TOKEN",
            message="Re-enrolment link is invalid or has expired.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    # Disable previous factors & clear recovery codes; keep exact same user record
    await db.execute(
        update(MfaFactor)
        .where(
            MfaFactor.user_id == user.id,
            MfaFactor.factor_type == "TOTP",
            MfaFactor.disabled_at.is_(None),
        )
        .values(disabled_at=now)
    )
    await db.execute(delete(MfaRecoveryCode).where(MfaRecoveryCode.user_id == user.id))

    secret_b32 = generate_totp_secret()
    db.add(
        MfaFactor(
            user_id=user.id,
            factor_type="TOTP",
            encrypted_secret=encrypt_mfa_secret(secret_b32, settings),
        )
    )
    token_row.used_at = now

    await _record_audit(
        db,
        actor_user_id=user.id,
        action="STAFF_MFA_REENROLLED",
        target_type="user",
        target_id=str(user.id),
        request_id=request_id,
    )
    await db.commit()

    totp_uri = build_totp_uri(secret_b32, user.email_normalized, issuer="Exavya")
    return user, totp_uri


async def verify_staff_mfa_enrollment(
    db: AsyncSession,
    payload: VerifyStaffMfaRequest,
    settings: Settings,
    *,
    request_id: str | None = None,
) -> list[str]:
    """Verify initial TOTP code, activate staff MFA factor, and return one-time recovery codes."""
    email_norm = normalize_email(payload.email)
    user = await db.scalar(select(User).where(User.email_normalized == email_norm))
    if user is None:
        raise AppError(
            code="INVALID_CREDENTIALS",
            message="Invalid credentials or MFA code.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    valid, _ = verify_password(payload.password, user.password_hash, settings)
    if not valid:
        raise AppError(
            code="INVALID_CREDENTIALS",
            message="Invalid credentials or MFA code.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    factor = await db.scalar(
        select(MfaFactor)
        .where(
            MfaFactor.user_id == user.id,
            MfaFactor.factor_type == "TOTP",
            MfaFactor.disabled_at.is_(None),
        )
        .order_by(MfaFactor.created_at.desc())
        .limit(1)
    )
    if factor is None:
        raise AppError(
            code="MFA_NOT_ENROLLED",
            message="No active MFA factor found.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    now = datetime.now(UTC)
    if factor.locked_until is not None and factor.locked_until > now:
        raise AppError(
            code="MFA_LOCKED",
            message="Too many failed authenticator attempts. Please try again later.",
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        )

    secret_b32 = decrypt_mfa_secret(factor.encrypted_secret, settings)
    matched_step = verify_totp_step(secret_b32, payload.totp_code, window=1)
    if matched_step is None:
        factor.failed_attempts += 1
        if factor.failed_attempts >= MFA_MAX_FAILED_ATTEMPTS:
            factor.locked_until = now + timedelta(minutes=MFA_LOCKOUT_MINUTES)
        await db.commit()
        raise AppError(
            code="INVALID_MFA_CODE",
            message="Invalid credentials or MFA code.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    factor.verified_at = now
    factor.last_used_step = matched_step
    factor.failed_attempts = 0
    factor.locked_until = None

    # Issue a fresh set of one-time recovery codes (returned once, stored as keyed hashes)
    await db.execute(delete(MfaRecoveryCode).where(MfaRecoveryCode.user_id == user.id))
    recovery_codes = generate_recovery_codes(RECOVERY_CODE_COUNT)
    for code in recovery_codes:
        db.add(
            MfaRecoveryCode(
                user_id=user.id,
                code_hash=hash_recovery_code(code, settings),
            )
        )

    await _record_audit(
        db,
        actor_user_id=user.id,
        action="STAFF_MFA_VERIFIED",
        target_type="user",
        target_id=str(user.id),
        request_id=request_id,
    )
    await db.commit()
    return recovery_codes


async def login_staff(
    db: AsyncSession,
    payload: StaffLoginRequest,
    settings: Settings,
    *,
    user_agent: str | None = None,
    prior_session_token: str | None = None,
    request_id: str | None = None,
) -> SessionTokens:
    """Authenticate staff with password + verified TOTP (replay-blocked) or recovery code."""
    email_norm = normalize_email(payload.email)
    user = await db.scalar(select(User).where(User.email_normalized == email_norm))
    if user is None:
        raise AppError(
            code="INVALID_CREDENTIALS",
            message="Invalid credentials or MFA code.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    valid, needs_rehash = verify_password(payload.password, user.password_hash, settings)
    if not valid:
        raise AppError(
            code="INVALID_CREDENTIALS",
            message="Invalid credentials or MFA code.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    staff_profile = await db.scalar(select(StaffProfile).where(StaffProfile.user_id == user.id))
    if (
        staff_profile is None
        or staff_profile.staff_status != "ACTIVE"
        or user.account_status != "ACTIVE"
    ):
        raise AppError(
            code="ACCOUNT_NOT_ACTIVE",
            message="Staff account is not active.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    active_factor = await db.scalar(
        select(MfaFactor)
        .where(
            MfaFactor.user_id == user.id,
            MfaFactor.factor_type == "TOTP",
            MfaFactor.disabled_at.is_(None),
        )
        .order_by(MfaFactor.created_at.desc())
        .limit(1)
    )
    if active_factor is None:
        raise AppError(
            code="MFA_REQUIRED",
            message="Staff MFA enrollment must be completed before login.",
            status_code=status.HTTP_403_FORBIDDEN,
        )
    if active_factor.verified_at is None:
        raise AppError(
            code="MFA_NOT_VERIFIED",
            message=(
                "Your authenticator setup is not confirmed yet. "
                "Confirm one 6-digit code to finish setup."
            ),
            status_code=status.HTTP_403_FORBIDDEN,
        )

    now = datetime.now(UTC)
    if active_factor.locked_until is not None and active_factor.locked_until > now:
        raise AppError(
            code="MFA_LOCKED",
            message="Too many failed authenticator attempts. Please wait 15 minutes and try again.",
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        )

    submitted = payload.totp_code.strip()
    verified_via = ""

    if len(submitted) == 6 and submitted.isdigit():
        secret_b32 = decrypt_mfa_secret(active_factor.encrypted_secret, settings)
        matched_step = verify_totp_step(secret_b32, submitted, window=1)
        if matched_step is not None and (
            active_factor.last_used_step is None or matched_step > active_factor.last_used_step
        ):
            active_factor.last_used_step = matched_step
            verified_via = "TOTP"
    else:
        code_hash = hash_recovery_code(submitted, settings)
        rec = await db.scalar(
            select(MfaRecoveryCode).where(
                MfaRecoveryCode.user_id == user.id,
                MfaRecoveryCode.code_hash == code_hash,
                MfaRecoveryCode.used_at.is_(None),
            )
        )
        if rec is not None:
            rec.used_at = now
            verified_via = "RECOVERY_CODE"

    if not verified_via:
        active_factor.failed_attempts += 1
        if active_factor.failed_attempts >= MFA_MAX_FAILED_ATTEMPTS:
            active_factor.locked_until = now + timedelta(minutes=MFA_LOCKOUT_MINUTES)
        await _record_audit(
            db,
            actor_user_id=user.id,
            action="STAFF_LOGIN_MFA_FAILED",
            target_type="user",
            target_id=str(user.id),
            request_id=request_id,
        )
        await db.commit()
        raise AppError(
            code="INVALID_CREDENTIALS",
            message="Invalid credentials or MFA code.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    active_factor.failed_attempts = 0
    active_factor.locked_until = None

    if needs_rehash:
        user.password_hash = hash_password(payload.password, settings)

    tokens = await _create_session(
        db,
        user_id=user.id,
        ttl_seconds=settings.staff_session_absolute_timeout_seconds,
        user_agent=user_agent,
        prior_session_token=prior_session_token,
    )
    await _record_audit(
        db,
        actor_user_id=user.id,
        action="STAFF_LOGIN" if verified_via == "TOTP" else "STAFF_LOGIN_RECOVERY_CODE",
        target_type="user",
        target_id=str(user.id),
        request_id=request_id,
    )
    await db.commit()
    return tokens


async def logout_session(
    db: AsyncSession,
    *,
    session_id: UUID,
    user_id: UUID,
    request_id: str | None = None,
) -> None:
    """Revoke the current session."""
    now = datetime.now(UTC)
    await db.execute(update(Session).where(Session.id == session_id).values(revoked_at=now))
    await _record_audit(
        db,
        actor_user_id=user_id,
        action="LOGOUT",
        target_type="session",
        target_id=str(session_id),
        request_id=request_id,
    )
    await db.commit()


# Legacy password reset helpers restricted strictly to CANDIDATE accounts
async def request_password_reset(
    db: AsyncSession,
    email: str,
    *,
    request_id: str | None = None,
) -> str | None:
    """Create a password reset token for an ACTIVE CANDIDATE account only."""
    email_norm = normalize_email(email)
    user = await db.scalar(select(User).where(User.email_normalized == email_norm))
    if user is None or user.account_status != "ACTIVE":
        return None
    if await _is_staff_or_admin_user(db, user.id):
        return None

    raw_token = generate_opaque_token(32)
    now = datetime.now(UTC)
    db.add(
        EmailToken(
            user_id=user.id,
            token_hash=hash_token(raw_token),
            purpose="PASSWORD_RESET",
            expires_at=now + timedelta(minutes=30),
        )
    )
    await _record_audit(
        db,
        actor_user_id=user.id,
        action="PASSWORD_RESET_REQUESTED",
        target_type="user",
        target_id=str(user.id),
        request_id=request_id,
    )
    await db.commit()
    return raw_token


async def reset_password(
    db: AsyncSession,
    payload: PasswordResetRequest,
    settings: Settings,
    *,
    request_id: str | None = None,
) -> None:
    """Reset password for a CANDIDATE account using a valid legacy reset token."""
    now = datetime.now(UTC)
    token_row = await db.scalar(
        select(EmailToken).where(
            EmailToken.token_hash == hash_token(payload.token),
            EmailToken.purpose == "PASSWORD_RESET",
        )
    )
    if token_row is None or token_row.used_at is not None or token_row.expires_at <= now:
        raise AppError(
            code="INVALID_OR_EXPIRED_TOKEN",
            message="Password reset token is invalid or has expired.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    user = await db.scalar(select(User).where(User.id == token_row.user_id))
    if user is None:
        raise AppError(
            code="INVALID_OR_EXPIRED_TOKEN",
            message="Password reset token is invalid or has expired.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    if await _is_staff_or_admin_user(db, user.id):
        raise AppError(
            code="FORBIDDEN",
            message="Password reset is available for candidate accounts only.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    token_row.used_at = now
    user.password_hash = hash_password(payload.new_password, settings)

    await db.execute(
        update(Session)
        .where(Session.user_id == user.id, Session.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    await _record_audit(
        db,
        actor_user_id=user.id,
        action="PASSWORD_RESET_COMPLETED",
        target_type="user",
        target_id=str(user.id),
        request_id=request_id,
    )
    await db.commit()
