"""Institution normalisation, search, import reconciliation, and review workflow."""

import hashlib
import json
import re
from datetime import UTC, datetime
from uuid import UUID

from fastapi import status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.models import (
    AuditEvent,
    Institution,
    InstitutionAlias,
    InstitutionImportBatch,
    InstitutionReviewRequest,
    InstitutionSourceRecord,
)
from app.modules.institutions.schemas import (
    CreateInstitutionReviewRequest,
    InstitutionImportBatchRequest,
    ResolveInstitutionReviewRequest,
)

_WHITESPACE_RE = re.compile(r"\s+")
_PUNCT_RE = re.compile(r"[^\w\s]")


def normalize_institution_name(name: str) -> str:
    """Normalize institution name for consistent matching and trigram search."""
    cleaned = _PUNCT_RE.sub(" ", name.lower())
    return _WHITESPACE_RE.sub(" ", cleaned).strip()


async def search_institutions(
    db: AsyncSession,
    *,
    query: str,
    state_code: str | None = None,
    limit: int = 20,
) -> list[Institution]:
    """Search active institutions by canonical name or alias using bound parameters."""
    norm_q = normalize_institution_name(query)
    if not norm_q:
        return []

    alias_subq = select(InstitutionAlias.institution_id).where(
        InstitutionAlias.alias_normalised.ilike(f"%{norm_q}%")
    )
    stmt = (
        select(Institution)
        .where(
            Institution.status == "ACTIVE",
            or_(
                Institution.normalised_name.ilike(f"%{norm_q}%"),
                Institution.id.in_(alias_subq),
            ),
        )
        .order_by(Institution.canonical_name)
        .limit(limit)
    )
    if state_code:
        stmt = stmt.where(Institution.state_code == state_code.strip().upper())

    return list((await db.execute(stmt)).scalars().all())


async def create_review_request(
    db: AsyncSession,
    *,
    candidate_user_id: UUID,
    payload: CreateInstitutionReviewRequest,
    request_id: str | None = None,
) -> InstitutionReviewRequest:
    """Submit a candidate's unlisted institution for staff verification."""
    req = InstitutionReviewRequest(
        candidate_user_id=candidate_user_id,
        submitted_name=payload.submitted_name.strip(),
        state_code=payload.state_code.strip().upper(),
        status="PENDING",
    )
    db.add(req)
    await db.flush()
    db.add(
        AuditEvent(
            actor_user_id=candidate_user_id,
            action="INSTITUTION_REVIEW_REQUESTED",
            target_type="institution_review_request",
            target_id=str(req.id),
            request_id=request_id,
        )
    )
    await db.commit()
    return req


async def resolve_review_request(
    db: AsyncSession,
    *,
    review_request_id: UUID,
    reviewer_user_id: UUID,
    payload: ResolveInstitutionReviewRequest,
    request_id: str | None = None,
) -> InstitutionReviewRequest:
    """Approve or reject an unlisted institution request."""
    req = await db.scalar(
        select(InstitutionReviewRequest).where(InstitutionReviewRequest.id == review_request_id)
    )
    if req is None:
        raise AppError(
            code="REVIEW_REQUEST_NOT_FOUND",
            message="Institution review request not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    if req.status != "PENDING":
        raise AppError(
            code="REVIEW_REQUEST_ALREADY_RESOLVED",
            message="This review request has already been resolved.",
            status_code=status.HTTP_409_CONFLICT,
        )

    now = datetime.now(UTC)
    req.status = payload.decision
    req.reviewed_by = reviewer_user_id
    req.reviewed_at = now

    if payload.decision == "APPROVED":
        norm_name = normalize_institution_name(req.submitted_name)
        existing = await db.scalar(
            select(Institution).where(
                Institution.normalised_name == norm_name,
                Institution.state_code == req.state_code,
            )
        )
        if existing is None:
            db.add(
                Institution(
                    canonical_name=req.submitted_name,
                    normalised_name=norm_name,
                    institution_type=payload.institution_type.strip().upper(),
                    state_code=req.state_code,
                    district=payload.district.strip() if payload.district else None,
                    status="ACTIVE",
                    last_verified_at=now,
                )
            )

    db.add(
        AuditEvent(
            actor_user_id=reviewer_user_id,
            action=f"INSTITUTION_REVIEW_{payload.decision}",
            target_type="institution_review_request",
            target_id=str(req.id),
            request_id=request_id,
        )
    )
    await db.commit()
    return req


async def import_institution_batch(
    db: AsyncSession,
    *,
    payload: InstitutionImportBatchRequest,
    actor_user_id: UUID,
    request_id: str | None = None,
) -> InstitutionImportBatch:
    """Import official source records and reconcile into canonical institutions."""
    batch_digest = hashlib.sha256(
        json.dumps(payload.model_dump(), sort_keys=True).encode("utf-8")
    ).hexdigest()
    now = datetime.now(UTC)

    batch = InstitutionImportBatch(
        source_code=payload.source_code,
        file_hash=batch_digest,
        status="RUNNING",
        records_seen=len(payload.records),
        created_by=actor_user_id,
    )
    db.add(batch)
    await db.flush()

    created = 0
    updated = 0
    rejected = 0

    for item in payload.records:
        norm_name = normalize_institution_name(item.name)
        if not norm_name:
            rejected += 1
            continue

        state_code = item.state_code.strip().upper()
        inst_type = item.institution_type.strip().upper()

        src = await db.scalar(
            select(InstitutionSourceRecord).where(
                InstitutionSourceRecord.source_code == payload.source_code,
                InstitutionSourceRecord.source_record_id == item.source_record_id,
            )
        )

        institution: Institution | None = None
        if src is not None and src.institution_id is not None:
            institution = await db.scalar(
                select(Institution).where(Institution.id == src.institution_id)
            )

        if institution is None:
            institution = await db.scalar(
                select(Institution).where(
                    Institution.normalised_name == norm_name,
                    Institution.state_code == state_code,
                )
            )

        if institution is None:
            institution = Institution(
                canonical_name=item.name.strip(),
                normalised_name=norm_name,
                institution_type=inst_type,
                state_code=state_code,
                district=item.district.strip() if item.district else None,
                status="ACTIVE",
                last_verified_at=now,
            )
            db.add(institution)
            await db.flush()
            created += 1
        else:
            institution.last_verified_at = now
            updated += 1

        if src is None:
            db.add(
                InstitutionSourceRecord(
                    institution_id=institution.id,
                    source_code=payload.source_code,
                    source_record_id=item.source_record_id,
                    raw_name=item.name.strip(),
                    raw_payload=item.raw_payload,
                    source_updated_at=now,
                    import_batch_id=batch.id,
                )
            )
        else:
            src.institution_id = institution.id
            src.raw_name = item.name.strip()
            src.raw_payload = item.raw_payload
            src.source_updated_at = now
            src.import_batch_id = batch.id

        for alias in item.aliases:
            alias_norm = normalize_institution_name(alias)
            if not alias_norm:
                continue
            existing_alias = await db.scalar(
                select(InstitutionAlias).where(
                    InstitutionAlias.institution_id == institution.id,
                    InstitutionAlias.alias_normalised == alias_norm,
                )
            )
            if existing_alias is None:
                db.add(
                    InstitutionAlias(
                        institution_id=institution.id,
                        alias_normalised=alias_norm,
                        source=payload.source_code,
                    )
                )

    batch.records_created = created
    batch.records_updated = updated
    batch.records_rejected = rejected
    batch.status = "COMPLETED"
    batch.completed_at = datetime.now(UTC)

    db.add(
        AuditEvent(
            actor_user_id=actor_user_id,
            action="INSTITUTION_IMPORT_COMPLETED",
            target_type="institution_import_batch",
            target_id=str(batch.id),
            request_id=request_id,
            metadata_json={
                "source_code": payload.source_code,
                "created": created,
                "updated": updated,
                "rejected": rejected,
            },
        )
    )
    await db.commit()
    return batch
