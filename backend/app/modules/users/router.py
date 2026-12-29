"""User profile endpoints (/api/v1/me)."""

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.auth import AuthenticatedPrincipal, get_current_principal, verify_csrf
from app.core.errors import AppError
from app.db.session import get_db_session
from app.models import Institution, InstitutionReviewRequest, StudentProfile
from app.modules.institutions.service import normalize_institution_name
from app.modules.users.schemas import MeResponse, UpdateCandidateProfileRequest

router = APIRouter(tags=["users"])


async def _institution_name(db: AsyncSession, institution_id: object) -> str | None:
    if institution_id is None:
        return None
    inst = await db.scalar(select(Institution).where(Institution.id == institution_id))
    return inst.canonical_name if inst else None


@router.get("/me", response_model=MeResponse)
async def get_me(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> MeResponse:
    """Return current authenticated user profile and roles."""
    profile = await db.scalar(
        select(StudentProfile).where(StudentProfile.user_id == principal.user_id)
    )
    inst_name = await _institution_name(db, profile.institution_id if profile else None)
    return MeResponse(
        user_id=principal.user_id,
        email=principal.email,
        roles=sorted(principal.roles),
        permissions=sorted(principal.permissions),
        full_name=profile.full_name if profile else None,
        institution_id=profile.institution_id if profile else None,
        institution_name=inst_name,
        programme=profile.programme if profile else None,
    )


@router.patch(
    "/me/profile",
    response_model=MeResponse,
    dependencies=[Depends(verify_csrf)],
)
async def update_my_profile(
    payload: UpdateCandidateProfileRequest,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db_session),
) -> MeResponse:
    """Update allowed candidate profile fields for the authenticated owner only."""
    if "CANDIDATE" not in principal.roles:
        raise AppError(
            code="FORBIDDEN",
            message="Only candidates can update candidate profile fields.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    profile = await db.scalar(
        select(StudentProfile).where(StudentProfile.user_id == principal.user_id)
    )
    if profile is None:
        raise AppError(
            code="PROFILE_NOT_FOUND",
            message="Candidate profile not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    inst_name: str | None = None
    if payload.institution_id is not None:
        inst = await db.scalar(
            select(Institution).where(Institution.id == payload.institution_id)
        )
        if inst is None:
            raise AppError(
                code="INVALID_INSTITUTION",
                message="Selected institution was not found.",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        profile.institution_id = payload.institution_id
        inst_name = inst.canonical_name
    elif payload.other_institution_name and payload.other_institution_state:
        clean_name = payload.other_institution_name.strip()
        clean_state = payload.other_institution_state.strip().upper()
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
                    candidate_user_id=principal.user_id,
                    submitted_name=clean_name,
                    state_code=clean_state,
                    status="PENDING",
                )
            )
        profile.institution_id = existing_inst.id
        inst_name = existing_inst.canonical_name
    elif profile.institution_id is not None:
        inst_name = await _institution_name(db, profile.institution_id)

    if payload.full_name is not None:
        profile.full_name = payload.full_name.strip()
    if payload.programme is not None:
        profile.programme = payload.programme.strip()
    if payload.study_year is not None:
        profile.study_year = payload.study_year
    if payload.semester is not None:
        profile.semester = payload.semester

    await db.commit()
    return MeResponse(
        user_id=principal.user_id,
        email=principal.email,
        roles=sorted(principal.roles),
        permissions=sorted(principal.permissions),
        full_name=profile.full_name,
        institution_id=profile.institution_id,
        institution_name=inst_name,
        programme=profile.programme,
    )
