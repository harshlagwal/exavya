"""Application-layer encryption helper for sensitive interview transcripts & resumes."""

import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import get_settings


def _get_fernet() -> Fernet:
    raw = get_settings().mfa_encryption_key.get_secret_value().encode("utf-8")
    digest = hashlib.sha256(b"exavya-interview-pii-v1:" + raw).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_text(plaintext: str) -> str:
    """Encrypt sensitive interview text at rest."""
    return _get_fernet().encrypt(plaintext.encode("utf-8")).decode("ascii")


def decrypt_text(ciphertext: str) -> str:
    """Decrypt stored interview text; returns empty string if invalid."""
    try:
        return _get_fernet().decrypt(ciphertext.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError):
        return ""
