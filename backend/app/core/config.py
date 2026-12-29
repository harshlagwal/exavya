"""Application configuration loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
ENV_FILES = (str(BACKEND_DIR / ".env"), str(BACKEND_DIR.parent / ".env"), ".env")


class Settings(BaseSettings):
    """Typed runtime configuration for API and worker processes."""

    model_config = SettingsConfigDict(
        env_file=ENV_FILES,
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_env: Literal["development", "test", "staging", "production"] = "development"
    app_name: str = "assessment-api"
    api_host: str = "127.0.0.1"
    api_port: int = 8000
    debug: bool = False

    # Exact allowed frontend origins; never use '*' with credentials
    candidate_portal_origin: str = "http://localhost:5173"
    staff_portal_origin: str = "http://localhost:5174"

    # PostgreSQL 18
    database_url: SecretStr = Field(
        default=SecretStr("postgresql+psycopg://assessment_runtime:dev@localhost:5432/assessment_dev")
    )
    migration_database_url: SecretStr = Field(
        default=SecretStr("postgresql+psycopg://assessment_owner:dev@localhost:5432/assessment_dev")
    )
    db_pool_size: int = Field(default=10, ge=1, le=100)
    db_max_overflow: int = Field(default=10, ge=0, le=100)
    db_pool_timeout_seconds: int = Field(default=30, ge=1, le=120)

    # Redis & Celery
    redis_url: str = "redis://localhost:6379/0"
    celery_broker_url: str = "redis://localhost:6379/1"
    celery_result_backend: str = "redis://localhost:6379/2"

    # Session, CSRF, MFA & Argon2id
    session_cookie_name: str = "__Host-assessment_session"
    csrf_cookie_name: str = "__Host-assessment_csrf"
    session_idle_timeout_seconds: int = Field(default=1800, ge=60)
    session_absolute_timeout_seconds: int = Field(default=43200, ge=300)
    staff_session_idle_timeout_seconds: int = Field(default=900, ge=60)
    staff_session_absolute_timeout_seconds: int = Field(default=14400, ge=300)
    mfa_encryption_key: SecretStr = Field(
        default=SecretStr("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
    )
    otp_hmac_secret: SecretStr = Field(default=SecretStr(""))
    brevo_api_key: SecretStr = Field(default=SecretStr(""))
    brevo_sender_email: str = ""
    brevo_sender_name: str = "Exavya"
    email_logo_url: str = ""
    public_site_url: str = ""
    argon2_memory_kib: int = Field(default=19456, ge=4096)
    argon2_time_cost: int = Field(default=2, ge=1)
    argon2_parallelism: int = Field(default=1, ge=1)

    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"

    # Private evidence object storage
    evidence_storage_backend: Literal["local", "s3"] = "local"
    evidence_local_dir: str = ".private_evidence"
    evidence_s3_bucket: str = ""
    evidence_s3_region: str = "ap-south-1"
    evidence_s3_endpoint_url: str = ""
    evidence_s3_sse_algorithm: str = "AES256"
    evidence_max_bytes: int = Field(default=2 * 1024 * 1024, ge=65536, le=10 * 1024 * 1024)
    evidence_retention_days: int = Field(default=90, ge=1, le=3650)
    evidence_post_termination_window_seconds: int = Field(default=60, ge=10, le=300)

    # Server-authoritative CV warning escalation policy
    proctoring_max_warnings: int = Field(default=3, ge=1, le=10)
    proctoring_cv_grace_seconds: int = Field(default=15, ge=5, le=300)
    proctoring_cv_absence_rearm_seconds: int = Field(default=5, ge=1, le=120)

    # Isolated Gemini Live Voice Lab (disabled in production)
    gemini_live_lab_enabled: bool = False
    gemini_api_key: SecretStr = Field(default=SecretStr(""))
    gemini_live_model: str = "gemini-live-1"
    gemini_live_lab_max_session_seconds: int = Field(default=300, ge=30, le=900)

    @property
    def cors_origins(self) -> list[str]:
        """Return deduplicated non-empty allowed CORS origins."""
        origins = [self.candidate_portal_origin.strip(), self.staff_portal_origin.strip()]
        if self.app_env == "development":
            origins.extend(
                [
                    "https://localhost:5173",
                    "https://localhost:5174",
                    "http://127.0.0.1:5173",
                    "https://127.0.0.1:5173",
                ]
            )
        return [origin for origin in dict.fromkeys(origins) if origin]

    @property
    def expose_docs(self) -> bool:
        """Expose OpenAPI docs only in non-production environments."""
        return self.app_env != "production"

    def assert_production_safe(self) -> None:
        """Fail fast at app startup if insecure default secrets or debug flags are active."""
        mfa_key = self.mfa_encryption_key.get_secret_value().strip()
        otp_key = self.otp_hmac_secret.get_secret_value().strip()
        placeholder_mfa = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="

        def _is_placeholder(val: str) -> bool:
            upper = val.upper()
            return (
                not val
                or val == placeholder_mfa
                or "CHANGE_ME" in upper
                or "PLACEHOLDER" in upper
                or "EXAMPLE" in upper
                or len(val) < 32
                or len(set(val)) < 4
            )

        if self.app_env != "test":
            if _is_placeholder(mfa_key):
                raise ValueError(
                    "MFA_ENCRYPTION_KEY must be set to a unique secret (>=32 chars, not a "
                    "placeholder). Rotating an existing key requires re-enrolling staff TOTP."
                )
            if _is_placeholder(otp_key):
                raise ValueError(
                    "OTP_HMAC_SECRET must be set to a unique secret (>=32 chars, not a "
                    "placeholder)."
                )
            if mfa_key == otp_key:
                raise ValueError(
                    "MFA_ENCRYPTION_KEY and OTP_HMAC_SECRET must be separate distinct keys."
                )

        if self.app_env in ("staging", "production"):
            if self.debug:
                raise ValueError("DEBUG must be False in staging/production environments.")
            if (
                self.evidence_storage_backend == "s3"
                and not self.evidence_s3_bucket.strip()
            ):
                raise ValueError(
                    "EVIDENCE_S3_BUCKET must be configured when EVIDENCE_STORAGE_BACKEND=s3."
                )


@lru_cache
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()
