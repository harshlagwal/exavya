"""Strict Pydantic DTOs for authentication, OTP flows, staff invitations, and MFA."""

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field

OtpPurpose = Literal["SIGNUP", "PASSWORD_RESET"]


class StrictAuthModel(BaseModel):
    """Base DTO rejecting unexpected fields to block mass-assignment."""

    model_config = ConfigDict(extra="forbid")


class OtpRequestPayload(StrictAuthModel):
    """Request a 6-digit OTP by email (enumeration-safe)."""

    email: EmailStr
    purpose: OtpPurpose


class OtpVerifyPayload(StrictAuthModel):
    """Verify a 6-digit OTP for a specific email and purpose."""

    email: EmailStr
    purpose: OtpPurpose
    otp: str = Field(min_length=6, max_length=6)


class OtpVerifyResponse(BaseModel):
    """Short-lived, single-use setup token bound to email and purpose."""

    setup_token: str
    expires_in_seconds: int
    message: str


class CompleteCandidateSignupRequest(StrictAuthModel):
    """Finalize candidate signup after email OTP verification."""

    email: EmailStr
    setup_token: str = Field(min_length=16, max_length=256)
    full_name: str = Field(min_length=2, max_length=200)
    password: str = Field(min_length=10, max_length=128)
    consent_accepted: bool
    institution_id: UUID | None = None
    other_institution_name: str | None = Field(default=None, min_length=2, max_length=300)
    other_institution_state: str | None = Field(default=None, min_length=2, max_length=16)
    programme: str | None = Field(default=None, max_length=120)
    study_year: int | None = Field(default=None, ge=1, le=10)
    semester: int | None = Field(default=None, ge=1, le=20)


class CompleteCandidateSignupResponse(BaseModel):
    """Safe response after OTP-verified candidate registration."""

    user_id: UUID
    account_status: str
    message: str


class CompletePasswordResetRequest(StrictAuthModel):
    """Finalize candidate password reset after email OTP verification."""

    email: EmailStr
    setup_token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=10, max_length=128)


class CandidateRegisterRequest(StrictAuthModel):
    """Deprecated legacy candidate sign-up payload (route disabled in favour of OTP)."""

    full_name: str = Field(min_length=2, max_length=200)
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)
    institution_id: UUID | None = None
    other_institution_name: str | None = Field(default=None, min_length=2, max_length=300)
    other_institution_state: str | None = Field(default=None, min_length=2, max_length=16)
    programme: str | None = Field(default=None, max_length=120)
    study_year: int | None = Field(default=None, ge=1, le=10)
    semester: int | None = Field(default=None, ge=1, le=20)


class CandidateRegisterResponse(BaseModel):
    """Safe response after candidate registration."""

    user_id: UUID
    account_status: str
    message: str
    verification_token: str | None = None


class VerifyEmailRequest(StrictAuthModel):
    """Email verification token submission."""

    token: str = Field(min_length=16, max_length=256)


class LoginRequest(StrictAuthModel):
    """Candidate sign-in payload."""

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class StaffLoginRequest(StrictAuthModel):
    """Staff sign-in payload requiring TOTP code or one-time recovery code."""

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    totp_code: str = Field(min_length=6, max_length=20)


class StaffInviteRequest(StrictAuthModel):
    """Admin-only staff invitation request."""

    email: EmailStr
    roles: list[str] = Field(min_length=1, max_length=5)


class StaffInviteResponse(BaseModel):
    """Response when a staff invitation is created."""

    invitation_id: UUID
    email: str
    expires_at: str
    invite_token: str | None = None


class AcceptStaffInviteRequest(StrictAuthModel):
    """Invitee payload to activate staff account and enroll TOTP MFA."""

    token: str = Field(min_length=16, max_length=256)
    display_name: str = Field(min_length=2, max_length=200)
    password: str = Field(min_length=12, max_length=128)


class AcceptStaffInviteResponse(BaseModel):
    """Returns TOTP provisioning URI for authenticator enrollment."""

    user_id: UUID
    totp_uri: str
    message: str


class StaffMfaReenrollRequest(StrictAuthModel):
    """Redeem a single-use admin-issued reset link to re-enrol TOTP for the same staff user."""

    token: str = Field(min_length=16, max_length=256)
    email: EmailStr


class StaffMfaReenrollResponse(BaseModel):
    """Returns a fresh TOTP provisioning URI to scan in Google Authenticator."""

    user_id: UUID
    totp_uri: str
    message: str


class VerifyStaffMfaRequest(StrictAuthModel):
    """Verify initial TOTP code to activate staff MFA factor."""

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    totp_code: str = Field(min_length=6, max_length=6)


class VerifyStaffMfaResponse(BaseModel):
    """Confirms MFA activation and returns one-time recovery codes (shown once)."""

    message: str
    recovery_codes: list[str]


class PasswordForgotRequest(StrictAuthModel):
    """Password reset request payload."""

    email: EmailStr


class PasswordResetRequest(StrictAuthModel):
    """Password reset completion payload."""

    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=10, max_length=128)


class MessageResponse(BaseModel):
    """Generic status message response."""

    message: str
