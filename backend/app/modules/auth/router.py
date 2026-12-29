"""Authentication HTTP endpoints under /api/v1/auth."""

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.auth import (
    AuthenticatedPrincipal,
    get_current_principal,
    require_permissions,
    verify_csrf,
)
from app.core.config import Settings, get_settings
from app.core.logging import request_id_ctx
from app.core.rate_limit import enforce_rate_limit, rate_limit
from app.core.security import hash_token, normalize_email
from app.db.session import get_db_session
from app.modules.auth import service
from app.modules.auth.email_service import send_otp_email_via_brevo
from app.modules.auth.schemas import (
    AcceptStaffInviteRequest,
    AcceptStaffInviteResponse,
    CandidateRegisterRequest,
    CompleteCandidateSignupRequest,
    CompleteCandidateSignupResponse,
    CompletePasswordResetRequest,
    LoginRequest,
    MessageResponse,
    OtpRequestPayload,
    OtpVerifyPayload,
    OtpVerifyResponse,
    PasswordForgotRequest,
    PasswordResetRequest,
    StaffInviteRequest,
    StaffInviteResponse,
    StaffLoginRequest,
    StaffMfaReenrollRequest,
    StaffMfaReenrollResponse,
    VerifyEmailRequest,
    VerifyStaffMfaRequest,
    VerifyStaffMfaResponse,
)

router = APIRouter(prefix="/auth", tags=["auth"])
require_role_assign = require_permissions("role:assign")


def _set_auth_cookies(
    response: Response,
    tokens: service.SessionTokens,
    settings: Settings,
) -> None:
    is_secure = settings.app_env != "test"
    response.set_cookie(
        key=settings.session_cookie_name,
        value=tokens.session_token,
        max_age=tokens.max_age_seconds,
        httponly=True,
        secure=is_secure,
        samesite="lax",
        path="/",
    )
    response.set_cookie(
        key=settings.csrf_cookie_name,
        value=tokens.csrf_token,
        max_age=tokens.max_age_seconds,
        httponly=False,
        secure=is_secure,
        samesite="lax",
        path="/",
    )


def _clear_auth_cookies(response: Response, settings: Settings) -> None:
    response.delete_cookie(key=settings.session_cookie_name, path="/")
    response.delete_cookie(key=settings.csrf_cookie_name, path="/")


# ============================================================
# Candidate Email OTP Flow (Signup & Candidate Password Reset)
# ============================================================


@router.post(
    "/otp/request",
    response_model=MessageResponse,
    dependencies=[Depends(rate_limit(scope="otp_request_ip", max_requests=10, window_seconds=900))],
)
async def otp_request(
    payload: OtpRequestPayload,
    request: Request,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    """Issue a 6-digit email OTP in the background; never reveals account existence."""
    email_norm = normalize_email(payload.email)
    # Per-email overall cap (resending never resets this bucket)
    await enforce_rate_limit(
        request,
        scope=f"otp_request_email_{payload.purpose}",
        identifier=hash_token(email_norm)[:24],
        max_requests=5,
        window_seconds=900,
    )
    client_ip = request.client.host if request.client else "unknown"
    dispatch = await service.request_email_otp(
        db,
        email=email_norm,
        purpose=payload.purpose,
        client_ip=client_ip,
        settings=settings,
        request_id=request_id_ctx.get(),
    )
    if dispatch is not None:
        recipient_email, raw_otp = dispatch
        background_tasks.add_task(
            send_otp_email_via_brevo,
            to_email=recipient_email,
            otp_code=raw_otp,
            purpose=payload.purpose,
            settings=settings,
        )
    return MessageResponse(
        message="If your request is eligible, a 6-digit verification code has been sent."
    )


@router.post(
    "/otp/verify",
    response_model=OtpVerifyResponse,
    dependencies=[Depends(rate_limit(scope="otp_verify_ip", max_requests=15, window_seconds=900))],
)
async def otp_verify(
    payload: OtpVerifyPayload,
    request: Request,
    db: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> OtpVerifyResponse:
    """Verify a 6-digit OTP and issue a short-lived, single-use setup token."""
    email_norm = normalize_email(payload.email)
    await enforce_rate_limit(
        request,
        scope=f"otp_verify_email_{payload.purpose}",
        identifier=hash_token(email_norm)[:24],
        max_requests=10,
        window_seconds=900,
    )
    setup_token, expires_in = await service.verify_email_otp(
        db,
        email=email_norm,
        purpose=payload.purpose,
        otp=payload.otp,
        settings=settings,
        request_id=request_id_ctx.get(),
    )
    return OtpVerifyResponse(
        setup_token=setup_token,
        expires_in_seconds=expires_in,
        message="Email verified. Please set your password to continue.",
    )


@router.post(
    "/candidates/complete-signup",
    response_model=CompleteCandidateSignupResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(rate_limit(scope="candidate_complete_signup", max_requests=10, window_seconds=60))
    ],
)
async def candidate_complete_signup(
    payload: CompleteCandidateSignupRequest,
    db: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> CompleteCandidateSignupResponse:
    """Complete candidate registration using a verified OTP setup token."""
    user = await service.complete_candidate_signup(
        db,
        payload,
        settings,
        request_id=request_id_ctx.get(),
    )
    return CompleteCandidateSignupResponse(
        user_id=user.id,
        account_status=user.account_status,
        message="Account created successfully. You can now sign in.",
    )


@router.post(
    "/password/complete-reset",
    response_model=MessageResponse,
    dependencies=[
        Depends(rate_limit(scope="password_complete_reset", max_requests=10, window_seconds=60))
    ],
)
async def password_complete_reset(
    payload: CompletePasswordResetRequest,
    db: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    """Complete candidate password reset using a verified OTP setup token."""
    await service.complete_candidate_password_reset(
        db,
        payload,
        settings,
        request_id=request_id_ctx.get(),
    )
    return MessageResponse(message="Password has been reset and active sessions were revoked.")


# Disabled legacy candidate registration route so email OTP cannot be bypassed
@router.post("/candidates/register", status_code=status.HTTP_410_GONE)
async def candidate_register_disabled(_payload: CandidateRegisterRequest) -> MessageResponse:
    """Legacy direct candidate signup is disabled; use the email OTP flow."""
    raise HTTPException(
        status_code=status.HTTP_410_GONE,
        detail="Direct signup is disabled. Please verify your email using the OTP flow.",
    )


@router.post(
    "/candidates/verify-email",
    response_model=MessageResponse,
    dependencies=[Depends(rate_limit(scope="verify_email", max_requests=15, window_seconds=60))],
)
async def candidate_verify_email(
    payload: VerifyEmailRequest,
    db: AsyncSession = Depends(get_db_session),
) -> MessageResponse:
    await service.verify_candidate_email(
        db,
        payload.token,
        request_id=request_id_ctx.get(),
    )
    return MessageResponse(message="Email verified successfully.")


@router.post(
    "/candidates/login",
    response_model=MessageResponse,
    dependencies=[Depends(rate_limit(scope="candidate_login", max_requests=15, window_seconds=60))],
)
async def candidate_login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    tokens = await service.login_candidate(
        db,
        payload,
        settings,
        user_agent=request.headers.get("User-Agent"),
        prior_session_token=request.cookies.get(settings.session_cookie_name),
        request_id=request_id_ctx.get(),
    )
    _set_auth_cookies(response, tokens, settings)
    return MessageResponse(message="Signed in successfully.")


# ============================================================
# Staff Invite, Hardened TOTP MFA Enrolment & Re-Enrolment
# ============================================================


@router.post(
    "/staff/invite",
    response_model=StaffInviteResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
async def staff_invite(
    payload: StaffInviteRequest,
    principal: AuthenticatedPrincipal = Depends(require_role_assign),
    db: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> StaffInviteResponse:
    invitation, raw_token = await service.create_staff_invitation(
        db,
        payload,
        invited_by=principal.user_id,
        request_id=request_id_ctx.get(),
    )
    return StaffInviteResponse(
        invitation_id=invitation.id,
        email=invitation.email_normalized,
        expires_at=invitation.expires_at.isoformat(),
        invite_token=raw_token if settings.app_env == "development" else None,
    )


@router.post(
    "/staff/accept-invite",
    response_model=AcceptStaffInviteResponse,
    dependencies=[
        Depends(rate_limit(scope="staff_accept_invite", max_requests=10, window_seconds=60))
    ],
)
async def staff_accept_invite(
    payload: AcceptStaffInviteRequest,
    db: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> AcceptStaffInviteResponse:
    user, totp_uri = await service.accept_staff_invitation(
        db,
        payload,
        settings,
        request_id=request_id_ctx.get(),
    )
    return AcceptStaffInviteResponse(
        user_id=user.id,
        totp_uri=totp_uri,
        message="Staff account activated. Scan the QR code and confirm one code to finish MFA.",
    )


@router.post(
    "/staff/mfa/reenroll",
    response_model=StaffMfaReenrollResponse,
    dependencies=[
        Depends(rate_limit(scope="staff_mfa_reenroll", max_requests=10, window_seconds=60))
    ],
)
async def staff_mfa_reenroll(
    payload: StaffMfaReenrollRequest,
    db: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> StaffMfaReenrollResponse:
    """Redeem a single-use admin-issued reset link to re-enrol TOTP for the same staff user."""
    user, totp_uri = await service.reenroll_staff_mfa(
        db,
        payload,
        settings,
        request_id=request_id_ctx.get(),
    )
    return StaffMfaReenrollResponse(
        user_id=user.id,
        totp_uri=totp_uri,
        message="Scan the new QR code in Google Authenticator and confirm one code to finish.",
    )


@router.post(
    "/staff/mfa/verify",
    response_model=VerifyStaffMfaResponse,
    dependencies=[
        Depends(rate_limit(scope="staff_mfa_verify", max_requests=10, window_seconds=60))
    ],
)
async def staff_mfa_verify(
    payload: VerifyStaffMfaRequest,
    db: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> VerifyStaffMfaResponse:
    recovery_codes = await service.verify_staff_mfa_enrollment(
        db,
        payload,
        settings,
        request_id=request_id_ctx.get(),
    )
    return VerifyStaffMfaResponse(
        message="MFA verified. Save these one-time recovery codes in a secure place.",
        recovery_codes=recovery_codes,
    )


@router.post(
    "/staff/login",
    response_model=MessageResponse,
    dependencies=[Depends(rate_limit(scope="staff_login", max_requests=10, window_seconds=60))],
)
async def staff_login(
    payload: StaffLoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    tokens = await service.login_staff(
        db,
        payload,
        settings,
        user_agent=request.headers.get("User-Agent"),
        prior_session_token=request.cookies.get(settings.session_cookie_name),
        request_id=request_id_ctx.get(),
    )
    _set_auth_cookies(response, tokens, settings)
    return MessageResponse(message="Staff signed in successfully.")


@router.post(
    "/logout",
    response_model=MessageResponse,
    dependencies=[Depends(verify_csrf)],
)
async def logout(
    response: Response,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    await service.logout_session(
        db,
        session_id=principal.session_id,
        user_id=principal.user_id,
        request_id=request_id_ctx.get(),
    )
    _clear_auth_cookies(response, settings)
    return MessageResponse(message="Logged out successfully.")


@router.post(
    "/password/forgot",
    response_model=MessageResponse,
    dependencies=[Depends(rate_limit(scope="password_forgot", max_requests=5, window_seconds=60))],
)
async def password_forgot(
    payload: PasswordForgotRequest,
    db: AsyncSession = Depends(get_db_session),
) -> MessageResponse:
    await service.request_password_reset(
        db,
        payload.email,
        request_id=request_id_ctx.get(),
    )
    return MessageResponse(
        message="If an active candidate account exists, reset instructions were sent."
    )


@router.post(
    "/password/reset",
    response_model=MessageResponse,
    dependencies=[Depends(rate_limit(scope="password_reset", max_requests=10, window_seconds=60))],
)
async def password_reset(
    payload: PasswordResetRequest,
    db: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> MessageResponse:
    await service.reset_password(
        db,
        payload,
        settings,
        request_id=request_id_ctx.get(),
    )
    return MessageResponse(message="Password has been reset and active sessions were revoked.")
