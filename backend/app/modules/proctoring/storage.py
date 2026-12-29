"""Private object storage abstraction for proctoring evidence snapshots."""

import importlib
from pathlib import Path
from typing import Any, Protocol
from uuid import uuid4

from app.core.config import Settings, get_settings


class EvidenceStorageError(RuntimeError):
    """Raised when private evidence storage fails or is misconfigured."""


class EvidenceStorage(Protocol):
    """Abstract storage interface for private evidence binary objects."""

    def put_bytes(self, object_key: str, data: bytes, content_type: str) -> None: ...

    def get_bytes(self, object_key: str) -> bytes | None: ...

    def delete(self, object_key: str) -> None: ...

    def exists(self, object_key: str) -> bool: ...


class LocalPrivateEvidenceStorage:
    """Private local filesystem storage outside any static/public web directory."""

    def __init__(self, base_dir: Path) -> None:
        self.base_dir = base_dir.resolve()
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def _safe_path(self, object_key: str) -> Path:
        clean = object_key.lstrip("/\\")
        if not clean or ".." in Path(clean).parts:
            raise EvidenceStorageError("Unsafe evidence object key.")
        target = (self.base_dir / clean).resolve()
        try:
            target.relative_to(self.base_dir)
        except ValueError as exc:
            raise EvidenceStorageError("Evidence key escapes private storage root.") from exc
        return target

    def put_bytes(self, object_key: str, data: bytes, content_type: str) -> None:
        _ = content_type
        target = self._safe_path(object_key)
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = target.with_name(f".{target.name}.{uuid4().hex}.tmp")
        try:
            tmp_path.write_bytes(data)
            tmp_path.replace(target)
        except OSError as exc:
            tmp_path.unlink(missing_ok=True)
            raise EvidenceStorageError(f"Failed to write evidence object: {exc}") from exc

    def get_bytes(self, object_key: str) -> bytes | None:
        target = self._safe_path(object_key)
        if not target.is_file():
            return None
        try:
            return target.read_bytes()
        except OSError as exc:
            raise EvidenceStorageError(f"Failed to read evidence object: {exc}") from exc

    def delete(self, object_key: str) -> None:
        target = self._safe_path(object_key)
        try:
            target.unlink(missing_ok=True)
        except OSError as exc:
            raise EvidenceStorageError(f"Failed to delete evidence object: {exc}") from exc

    def exists(self, object_key: str) -> bool:
        return self._safe_path(object_key).is_file()


class S3EvidenceStorage:
    """Private S3-compatible object storage with server-side encryption."""

    def __init__(
        self,
        *,
        bucket: str,
        region: str,
        endpoint_url: str = "",
        sse_algorithm: str = "AES256",
    ) -> None:
        if not bucket.strip():
            raise EvidenceStorageError("S3 evidence bucket is required.")
        try:
            boto3 = importlib.import_module("boto3")
        except ImportError as exc:
            raise EvidenceStorageError(
                "boto3 is required when EVIDENCE_STORAGE_BACKEND=s3."
            ) from exc

        kwargs: dict[str, Any] = {"region_name": region}
        if endpoint_url.strip():
            kwargs["endpoint_url"] = endpoint_url.strip()
        self._client = boto3.client("s3", **kwargs)
        self._bucket = bucket.strip()
        self._sse_algorithm = sse_algorithm.strip() or "AES256"

    def put_bytes(self, object_key: str, data: bytes, content_type: str) -> None:
        try:
            self._client.put_object(
                Bucket=self._bucket,
                Key=object_key,
                Body=data,
                ContentType=content_type,
                ServerSideEncryption=self._sse_algorithm,
            )
        except Exception as exc:
            raise EvidenceStorageError(f"S3 upload failed: {exc}") from exc

    def get_bytes(self, object_key: str) -> bytes | None:
        try:
            resp = self._client.get_object(Bucket=self._bucket, Key=object_key)
            return bytes(resp["Body"].read())
        except Exception as exc:
            if "NoSuchKey" in str(exc) or "404" in str(exc):
                return None
            raise EvidenceStorageError(f"S3 retrieval failed: {exc}") from exc

    def delete(self, object_key: str) -> None:
        try:
            self._client.delete_object(Bucket=self._bucket, Key=object_key)
        except Exception as exc:
            raise EvidenceStorageError(f"S3 delete failed: {exc}") from exc

    def exists(self, object_key: str) -> bool:
        try:
            self._client.head_object(Bucket=self._bucket, Key=object_key)
            return True
        except Exception:
            return False


def get_evidence_storage(settings: Settings | None = None) -> EvidenceStorage:
    """Return configured private evidence storage backend."""
    cfg = settings or get_settings()
    if cfg.evidence_storage_backend == "s3":
        return S3EvidenceStorage(
            bucket=cfg.evidence_s3_bucket,
            region=cfg.evidence_s3_region,
            endpoint_url=cfg.evidence_s3_endpoint_url,
            sse_algorithm=cfg.evidence_s3_sse_algorithm,
        )
    if cfg.app_env == "production":
        raise EvidenceStorageError("Local filesystem evidence storage is disallowed in production.")
    base_dir = Path(cfg.evidence_local_dir)
    if not base_dir.is_absolute():
        backend_root = Path(__file__).resolve().parents[3]
        base_dir = backend_root / base_dir
    return LocalPrivateEvidenceStorage(base_dir)
