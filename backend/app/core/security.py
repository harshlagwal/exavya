"""Cryptographic primitives: Argon2id passwords, opaque tokens, TOTP MFA, and Fernet."""

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from cryptography.fernet import Fernet

from app.core.config import Settings


def normalize_email(email: str) -> str:
    """Normalize email address for consistent uniqueness checks."""
    return email.strip().lower()


def generate_opaque_token(nbytes: int = 32) -> str:
    """Generate a cryptographically secure URL-safe opaque token."""
    return secrets.token_urlsafe(nbytes)


def hash_token(raw_token: str) -> str:
    """Return SHA-256 hex digest of an opaque token."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _otp_signing_key(settings: Settings) -> bytes:
    """Return the dedicated HMAC key for OTPs and recovery codes (separate from MFA key)."""
    raw = settings.otp_hmac_secret.get_secret_value().strip()
    if not raw:
        if settings.app_env == "test":
            return b"test-only-otp-hmac-secret-not-for-production"
        raise ValueError(
            "OTP_HMAC_SECRET is required and must be separate from MFA_ENCRYPTION_KEY."
        )
    return raw.encode("utf-8")


def generate_email_otp() -> str:
    """Generate a cryptographically secure 6-digit numeric OTP."""
    return f"{secrets.randbelow(1_000_000):06d}"


def hash_email_otp(
    email_normalized: str,
    purpose: str,
    otp_code: str,
    settings: Settings,
) -> str:
    """Return a keyed HMAC-SHA256 digest bound to email and purpose."""
    key = _otp_signing_key(settings)
    msg = f"otp:{purpose}:{email_normalized}:{otp_code.strip()}".encode()
    return hmac.new(key, msg, hashlib.sha256).hexdigest()


def verify_email_otp_hash(
    email_normalized: str,
    purpose: str,
    otp_code: str,
    expected_hash: str,
    settings: Settings,
) -> bool:
    """Constant-time verification of a 6-digit OTP against its keyed HMAC hash."""
    cleaned = otp_code.strip()
    if len(cleaned) != 6 or not cleaned.isdigit():
        return False
    computed = hash_email_otp(email_normalized, purpose, cleaned, settings)
    return hmac.compare_digest(computed, expected_hash)


def hash_ip_address(ip_address: str, settings: Settings) -> str:
    """Return a keyed HMAC-SHA256 digest of a client IP for privacy-preserving rate audits."""
    key = _otp_signing_key(settings)
    return hmac.new(key, f"ip:{ip_address}".encode(), hashlib.sha256).hexdigest()


def generate_recovery_codes(count: int = 8) -> list[str]:
    """Generate human-friendly one-time MFA recovery codes (XXXX-XXXX-XXXX)."""
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    codes: list[str] = []
    for _ in range(count):
        groups = [
            "".join(secrets.choice(alphabet) for _ in range(4))
            for _ in range(3)
        ]
        codes.append("-".join(groups))
    return codes


def hash_recovery_code(raw_code: str, settings: Settings) -> str:
    """Return a keyed HMAC-SHA256 hash of a normalized recovery code."""
    normalized = raw_code.strip().upper().replace("-", "").replace(" ", "")
    key = _otp_signing_key(settings)
    return hmac.new(key, f"recovery:{normalized}".encode(), hashlib.sha256).hexdigest()


def build_password_hasher(settings: Settings) -> PasswordHasher:
    """Create an Argon2id PasswordHasher from application settings."""
    return PasswordHasher(
        time_cost=settings.argon2_time_cost,
        memory_cost=settings.argon2_memory_kib,
        parallelism=settings.argon2_parallelism,
    )


def hash_password(password: str, settings: Settings) -> str:
    """Hash a plaintext password using Argon2id."""
    return build_password_hasher(settings).hash(password)


def verify_password(password: str, password_hash: str, settings: Settings) -> tuple[bool, bool]:
    """Verify password against Argon2id hash; return (is_valid, needs_rehash)."""
    hasher = build_password_hasher(settings)
    try:
        hasher.verify(password_hash, password)
    except VerifyMismatchError:
        return False, False
    return True, hasher.check_needs_rehash(password_hash)


def _derive_fernet(settings: Settings) -> Fernet:
    raw = settings.mfa_encryption_key.get_secret_value().encode("utf-8")
    digest = hashlib.sha256(raw).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_mfa_secret(secret_b32: str, settings: Settings) -> str:
    """Encrypt a base32 TOTP secret at rest using Fernet."""
    return _derive_fernet(settings).encrypt(secret_b32.encode("utf-8")).decode("utf-8")


def decrypt_mfa_secret(encrypted_secret: str, settings: Settings) -> str:
    """Decrypt a stored TOTP secret."""
    return _derive_fernet(settings).decrypt(encrypted_secret.encode("utf-8")).decode("utf-8")


def generate_totp_secret() -> str:
    """Generate a 160-bit base32 TOTP secret."""
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii").rstrip("=")


def build_totp_uri(secret_b32: str, email: str, issuer: str = "AssessmentOps") -> str:
    """Build an otpauth:// URI for authenticator apps."""
    label = quote(f"{issuer}:{email}")
    return f"otpauth://totp/{label}?secret={secret_b32}&issuer={quote(issuer)}&digits=6&period=30"


def _totp_at(secret_b32: str, counter: int) -> str:
    padded = secret_b32.upper() + "=" * ((8 - len(secret_b32) % 8) % 8)
    key = base64.b32decode(padded, casefold=True)
    msg = struct.pack(">Q", counter)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code_int = (struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF) % 1_000_000
    return f"{code_int:06d}"


def verify_totp_step(secret_b32: str, code: str, *, window: int = 1) -> int | None:
    """Verify a 6-digit TOTP code within +/- window 30s UTC steps; return matched step."""
    cleaned = code.strip()
    if len(cleaned) != 6 or not cleaned.isdigit():
        return None
    current_step = int(time.time()) // 30
    matched: int | None = None
    for delta in range(-window, window + 1):
        step = current_step + delta
        expected = _totp_at(secret_b32, step)
        if hmac.compare_digest(expected, cleaned):
            matched = step
    return matched


def verify_totp_code(secret_b32: str, code: str, *, window: int = 1) -> bool:
    """Verify a 6-digit TOTP code within +/- window 30-second steps."""
    return verify_totp_step(secret_b32, code, window=window) is not None
