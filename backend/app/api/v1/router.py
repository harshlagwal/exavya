"""Versioned /api/v1 router registration."""

from fastapi import APIRouter

from app.modules.analytics.router import router as analytics_router
from app.modules.appeals.router import candidate_appeals_router, staff_appeals_router
from app.modules.assessments.router import router as assessments_router
from app.modules.assignments.router import router as assignments_router
from app.modules.attempts.router import router as attempts_router
from app.modules.audit.router import router as audit_router
from app.modules.auth.router import router as auth_router
from app.modules.candidate_dashboard.router import router as candidate_dashboard_router
from app.modules.catalog.router import router as catalog_router
from app.modules.feedback.router import router as feedback_router
from app.modules.gemini_live_lab.router import router as gemini_live_lab_router
from app.modules.health.router import router as health_router
from app.modules.institutions.router import router as institutions_router
from app.modules.interviews.router import router as interviews_router
from app.modules.proctoring.router import router as proctoring_router
from app.modules.question_bank.router import router as question_bank_router
from app.modules.reports.router import candidate_reports_router, staff_reports_router
from app.modules.reviews.router import router as reviews_router
from app.modules.staff_operations.router import router as staff_operations_router
from app.modules.users.router import router as users_router

api_v1_router = APIRouter(prefix="/api/v1")
api_v1_router.include_router(health_router)
api_v1_router.include_router(analytics_router)
api_v1_router.include_router(auth_router)
api_v1_router.include_router(users_router)
api_v1_router.include_router(institutions_router)
api_v1_router.include_router(catalog_router)
api_v1_router.include_router(question_bank_router)
api_v1_router.include_router(assessments_router)
api_v1_router.include_router(assignments_router)
api_v1_router.include_router(candidate_dashboard_router)
api_v1_router.include_router(attempts_router)
api_v1_router.include_router(proctoring_router)
api_v1_router.include_router(reviews_router)
api_v1_router.include_router(staff_operations_router)
api_v1_router.include_router(staff_reports_router)
api_v1_router.include_router(candidate_reports_router)
api_v1_router.include_router(candidate_appeals_router)
api_v1_router.include_router(staff_appeals_router)
api_v1_router.include_router(audit_router)
api_v1_router.include_router(interviews_router)
api_v1_router.include_router(feedback_router)
api_v1_router.include_router(gemini_live_lab_router)
