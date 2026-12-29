"""ORM models exported for application use and Alembic metadata discovery."""

from app.models.assessment import Assessment, AssessmentAssignment, AssessmentBlueprint
from app.models.attempt import (
    AttemptAnswer,
    AttemptQuestion,
    AttemptQuestionOptionOrder,
    AttemptResult,
    ExamAttempt,
)
from app.models.audit import AuditEvent
from app.models.auth_tokens import (
    EmailOtp,
    EmailToken,
    MfaFactor,
    MfaRecoveryCode,
    StaffInvitation,
)
from app.models.catalog import Subject
from app.models.identity import (
    Permission,
    Role,
    RolePermission,
    Session,
    StaffProfile,
    StudentProfile,
    User,
    UserRole,
)
from app.models.institution import (
    Institution,
    InstitutionAlias,
    InstitutionImportBatch,
    InstitutionReviewRequest,
    InstitutionSourceRecord,
)
from app.models.interview import (
    Interview,
    InterviewAnswer,
    InterviewEvaluation,
    InterviewQuestion,
)
from app.models.notification import CandidateNotification
from app.models.proctoring import (
    AttemptWarning,
    CandidateAppeal,
    CandidateExaminationReport,
    ConsentRecord,
    EvidenceObject,
    ProctoringEvent,
    ProctoringSession,
    ReviewCase,
)
from app.models.question_bank import (
    Question,
    QuestionAnswerKey,
    QuestionBank,
    QuestionOption,
    QuestionVersion,
)
from app.models.feedback import CandidateFeedback
from app.models.visitor import VisitorEvent

__all__ = [
    "Assessment",
    "AssessmentAssignment",
    "AssessmentBlueprint",
    "AttemptAnswer",
    "AttemptQuestion",
    "AttemptQuestionOptionOrder",
    "AttemptResult",
    "AttemptWarning",
    "AuditEvent",
    "CandidateAppeal",
    "CandidateExaminationReport",
    "CandidateFeedback",
    "CandidateNotification",
    "ConsentRecord",
    "EmailOtp",
    "EmailToken",
    "EvidenceObject",
    "ExamAttempt",
    "Institution",
    "InstitutionAlias",
    "InstitutionImportBatch",
    "InstitutionReviewRequest",
    "InstitutionSourceRecord",
    "Interview",
    "InterviewAnswer",
    "InterviewEvaluation",
    "InterviewQuestion",
    "MfaFactor",
    "MfaRecoveryCode",
    "Permission",
    "ProctoringEvent",
    "ProctoringSession",
    "Question",
    "QuestionAnswerKey",
    "QuestionBank",
    "QuestionOption",
    "QuestionVersion",
    "ReviewCase",
    "Role",
    "RolePermission",
    "Session",
    "StaffInvitation",
    "StaffProfile",
    "StudentProfile",
    "Subject",
    "User",
    "UserRole",
    "VisitorEvent",
]
