"""Strict server-side validation and metadata-stripping re-encoding for evidence images."""

import hashlib
import io
from dataclasses import dataclass

from PIL import Image, ImageOps, UnidentifiedImageError

MAX_EVIDENCE_WIDTH = 1280
MAX_EVIDENCE_HEIGHT = 720
ALLOWED_FORMATS = frozenset({"JPEG", "WEBP"})
# Guard against decompression bombs (well above 1280x720)
MAX_DECODED_PIXELS = 4096 * 4096


class InvalidEvidenceImageError(ValueError):
    """Raised when uploaded evidence bytes fail strict image validation."""


@dataclass(frozen=True, slots=True)
class ProcessedEvidenceImage:
    """Canonical EXIF-stripped image ready for private storage."""

    data: bytes
    content_type: str
    width: int
    height: int
    sha256: str


def validate_and_reencode_evidence_image(
    raw_bytes: bytes,
    *,
    max_bytes: int = 2 * 1024 * 1024,
) -> ProcessedEvidenceImage:
    """Validate incoming JPEG/WebP bytes, strip EXIF/metadata, resize if needed, and re-encode."""
    if not raw_bytes:
        raise InvalidEvidenceImageError("Empty evidence file.")
    if len(raw_bytes) > max_bytes:
        raise InvalidEvidenceImageError(
            f"Evidence image exceeds maximum allowed size of {max_bytes} bytes."
        )

    previous_max = Image.MAX_IMAGE_PIXELS
    Image.MAX_IMAGE_PIXELS = MAX_DECODED_PIXELS
    try:
        with Image.open(io.BytesIO(raw_bytes)) as probe:
            if probe.format not in ALLOWED_FORMATS:
                raise InvalidEvidenceImageError(
                    "Only valid JPEG and WebP images are accepted."
                )
            probe.verify()

        with Image.open(io.BytesIO(raw_bytes)) as img:
            if img.format not in ALLOWED_FORMATS:
                raise InvalidEvidenceImageError(
                    "Only valid JPEG and WebP images are accepted."
                )
            img.load()
            normalized = ImageOps.exif_transpose(img)
            if normalized.mode != "RGB":
                normalized = normalized.convert("RGB")
            if normalized.width <= 0 or normalized.height <= 0:
                raise InvalidEvidenceImageError("Invalid image dimensions.")

            if normalized.width > MAX_EVIDENCE_WIDTH or normalized.height > MAX_EVIDENCE_HEIGHT:
                normalized.thumbnail(
                    (MAX_EVIDENCE_WIDTH, MAX_EVIDENCE_HEIGHT),
                    Image.Resampling.LANCZOS,
                )

            # Re-encode without copying EXIF/info dictionaries
            clean_img = Image.new("RGB", normalized.size)
            clean_img.paste(normalized)
            out = io.BytesIO()
            clean_img.save(out, format="JPEG", quality=85, optimize=True)
            canonical_bytes = out.getvalue()
            width, height = clean_img.size
    except InvalidEvidenceImageError:
        raise
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError) as exc:
        raise InvalidEvidenceImageError("Uploaded file is not a valid JPEG or WebP image.") from exc
    finally:
        Image.MAX_IMAGE_PIXELS = previous_max

    digest = hashlib.sha256(canonical_bytes).hexdigest()
    return ProcessedEvidenceImage(
        data=canonical_bytes,
        content_type="image/jpeg",
        width=width,
        height=height,
        sha256=digest,
    )
