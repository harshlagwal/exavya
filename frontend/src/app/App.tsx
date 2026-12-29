import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Component, type ErrorInfo, type ReactNode, Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ExavyaIntro } from "../components/brand/ExavyaIntro";
import { ExavyaLoader } from "../components/brand/ExavyaLoader";
import { CookieConsentBanner } from "../components/consent/CookieConsentBanner";
import { PwaInstallPrompt } from "../components/mobile/PwaInstallPrompt";
import { PwaUpdateToast } from "../components/mobile/PwaUpdateToast";
import { CandidateAssessmentsPage } from "../features/assessments/CandidateAssessmentsPage";
import { CandidateAppealsPage } from "../features/candidate-dashboard/CandidateAppealsPage";
import { CandidateAttemptsPage } from "../features/candidate-dashboard/CandidateAttemptsPage";
import { CandidateDashboardPage } from "../features/candidate-dashboard/CandidateDashboardPage";
import { CandidateProctoringPolicyPage } from "../features/candidate-dashboard/CandidateProctoringPolicyPage";
import { CandidateReportsPage } from "../features/candidate-dashboard/CandidateReportsPage";
import { CandidateSystemReadinessPage } from "../features/candidate-dashboard/CandidateSystemReadinessPage";
import { CandidateInterviewHistoryPage } from "../features/interviews/CandidateInterviewHistoryPage";
import { CandidateInterviewPage } from "../features/interviews/CandidateInterviewPage";
import { CandidateProfilePage } from "../features/profile/CandidateProfilePage";
import { useVisitorTracker } from "../lib/analytics/useVisitorTracker";

/**
 * Retry a dynamic route import once and auto-reload once if a stale Vite chunk
 * hash fails to fetch after a rebuild/HMR update.
 */
function lazyWithRetry<T extends { default: React.ComponentType<any> }>(
  factory: () => Promise<T>,
) {
  return lazy(async () => {
    try {
      const mod = await factory();
      window.sessionStorage.removeItem("exavya_chunk_reload");
      return mod;
    } catch (firstErr) {
      await new Promise((resolve) => window.setTimeout(resolve, 250));
      try {
        const mod = await factory();
        window.sessionStorage.removeItem("exavya_chunk_reload");
        return mod;
      } catch (secondErr) {
        const alreadyReloaded = window.sessionStorage.getItem("exavya_chunk_reload") === "1";
        if (!alreadyReloaded) {
          window.sessionStorage.setItem("exavya_chunk_reload", "1");
          window.location.reload();
        }
        throw secondErr ?? firstErr;
      }
    }
  });
}

class RouteErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      message: error?.message || "A view failed to load. Please reload the page.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Route render error:", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F5F8FF] p-6">
          <div className="max-w-md w-full rounded-2xl border border-[#DBEAFE] bg-white p-6 text-center space-y-3 shadow-sm">
            <h2 className="text-lg font-semibold text-[#172B4D]">Page failed to load</h2>
            <p className="text-xs text-[#5B6779]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => {
                window.sessionStorage.removeItem("exavya_chunk_reload");
                window.location.reload();
              }}
              className="inline-flex items-center justify-center rounded-xl bg-[#1877F2] px-4 py-2 text-sm font-medium text-white hover:bg-[#1565D8] cursor-pointer"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Keep public/secondary/heavy routes lazy with retry; portal sidebar routes are eagerly imported for instant 0ms navigation
const LandingPage = lazyWithRetry(() =>
  import("../features/landing/LandingPage").then((m) => ({ default: m.LandingPage })),
);
const LoginPage = lazyWithRetry(() =>
  import("../features/auth/LoginPage").then((m) => ({ default: m.LoginPage })),
);
const RegisterPage = lazyWithRetry(() =>
  import("../features/auth/RegisterPage").then((m) => ({ default: m.RegisterPage })),
);
const AccessibilityPage = lazyWithRetry(() =>
  import("../features/public/InfoPages").then((m) => ({ default: m.AccessibilityPage })),
);
const CookiePolicyPage = lazyWithRetry(() =>
  import("../features/public/InfoPages").then((m) => ({ default: m.CookiePolicyPage })),
);
const HowItWorksPage = lazyWithRetry(() =>
  import("../features/public/InfoPages").then((m) => ({ default: m.HowItWorksPage })),
);
const PrivacyNoticePage = lazyWithRetry(() =>
  import("../features/public/InfoPages").then((m) => ({ default: m.PrivacyNoticePage })),
);
const ProctoringNoticePage = lazyWithRetry(() =>
  import("../features/public/InfoPages").then((m) => ({ default: m.ProctoringNoticePage })),
);
const SecurityPage = lazyWithRetry(() =>
  import("../features/public/InfoPages").then((m) => ({ default: m.SecurityPage })),
);
const SupportPage = lazyWithRetry(() =>
  import("../features/public/InfoPages").then((m) => ({ default: m.SupportPage })),
);
const TermsOfServicePage = lazyWithRetry(() =>
  import("../features/public/InfoPages").then((m) => ({ default: m.TermsOfServicePage })),
);
const StaffAcceptInvitePage = lazyWithRetry(() =>
  import("../features/auth/StaffAcceptInvitePage").then((m) => ({
    default: m.StaffAcceptInvitePage,
  })),
);
const AiInterviewLandingPage = lazyWithRetry(() =>
  import("../features/public/AiInterviewLandingPage").then((m) => ({
    default: m.AiInterviewLandingPage,
  })),
);
const ReadinessPage = lazyWithRetry(() =>
  import("../features/exam/ReadinessPage").then((m) => ({ default: m.ReadinessPage })),
);
const CompanionCameraPage = lazyWithRetry(() =>
  import("../features/exam/CompanionCameraPage").then((m) => ({ default: m.CompanionCameraPage })),
);
const InterviewCompanionPage = lazyWithRetry(() =>
  import("../features/interviews/InterviewCompanionPage").then((m) => ({
    default: m.InterviewCompanionPage,
  })),
);
const ExamWorkspacePage = lazyWithRetry(() =>
  import("../features/exam/ExamWorkspacePage").then((m) => ({ default: m.ExamWorkspacePage })),
);
const ExamResultPage = lazyWithRetry(() =>
  import("../features/exam/ExamResultPage").then((m) => ({ default: m.ExamResultPage })),
);
const StaffInterviewsPage = lazyWithRetry(() =>
  import("../features/interviews/StaffInterviewsPage").then((m) => ({
    default: m.StaffInterviewsPage,
  })),
);
const OperationsOverviewPage = lazyWithRetry(() =>
  import("../features/operations/OperationsOverviewPage").then((m) => ({
    default: m.OperationsOverviewPage,
  })),
);
const StaffAnalyticsPage = lazyWithRetry(() =>
  import("../features/operations/StaffAnalyticsPage").then((m) => ({
    default: m.StaffAnalyticsPage,
  })),
);
const StaffFeedbackPage = lazyWithRetry(() =>
  import("../features/feedback/StaffFeedbackPage").then((m) => ({
    default: m.StaffFeedbackPage,
  })),
);
const StaffAppealsPage = lazyWithRetry(() =>
  import("../features/operations/StaffAppealsPage").then((m) => ({
    default: m.StaffAppealsPage,
  })),
);
const StaffExaminationsPage = lazyWithRetry(() =>
  import("../features/operations/StaffExaminationsPage").then((m) => ({
    default: m.StaffExaminationsPage,
  })),
);
const StaffProfilePage = lazyWithRetry(() =>
  import("../features/operations/StaffProfilePage").then((m) => ({
    default: m.StaffProfilePage,
  })),
);
const StaffExaminationDossierPage = lazyWithRetry(() =>
  import("../features/operations/StaffExaminationDossierPage").then((m) => ({
    default: m.StaffExaminationDossierPage,
  })),
);
const StaffAppealDossierPage = lazyWithRetry(() =>
  import("../features/operations/StaffAppealDossierPage").then((m) => ({
    default: m.StaffAppealDossierPage,
  })),
);
const GeminiLiveLabPage = lazyWithRetry(() =>
  import("../features/gemini-live-lab/GeminiLiveLabPage").then((m) => ({
    default: m.GeminiLiveLabPage,
  })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      refetchOnWindowFocus: false,
    },
  },
});

export function AppRoutes() {
  useVisitorTracker();
  return (
    <>
      <ExavyaIntro />
      <RouteErrorBoundary>
        <Suspense fallback={<ExavyaLoader fullScreen label="Loading Exavya" />}>
          <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/ai-interview" element={<AiInterviewLandingPage />} />
          <Route path="/how-it-works" element={<HowItWorksPage />} />
          <Route path="/proctoring-notice" element={<ProctoringNoticePage />} />
          <Route path="/security" element={<SecurityPage />} />
          <Route path="/privacy" element={<PrivacyNoticePage />} />
          <Route path="/cookies" element={<CookiePolicyPage />} />
          <Route path="/terms" element={<TermsOfServicePage />} />
          <Route path="/accessibility" element={<AccessibilityPage />} />
          <Route path="/support" element={<SupportPage />} />

          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/staff/login" element={<LoginPage staffMode />} />
          <Route path="/staff/accept-invite" element={<StaffAcceptInvitePage />} />

          <Route path="/candidate/dashboard" element={<CandidateDashboardPage />} />
          <Route path="/candidate/assessments" element={<CandidateAssessmentsPage />} />
          <Route path="/candidate/attempts" element={<CandidateAttemptsPage />} />
          <Route path="/candidate/reports" element={<CandidateReportsPage />} />
          <Route path="/candidate/readiness" element={<CandidateSystemReadinessPage />} />
          <Route path="/candidate/appeals" element={<CandidateAppealsPage />} />
          <Route path="/candidate/readiness/:assignmentId" element={<ReadinessPage />} />
          <Route path="/companion/:pairingCode" element={<CompanionCameraPage />} />
          <Route path="/companion/interview/:token" element={<InterviewCompanionPage />} />
          <Route path="/candidate/exam/:attemptId" element={<ExamWorkspacePage />} />
          <Route path="/candidate/exam/:attemptId/result" element={<ExamResultPage />} />
          <Route path="/candidate/profile" element={<CandidateProfilePage />} />
          <Route path="/candidate/interview" element={<CandidateInterviewPage />} />
          <Route path="/candidate/interview-history" element={<CandidateInterviewHistoryPage />} />
          <Route path="/candidate/proctoring-policy" element={<CandidateProctoringPolicyPage />} />

          <Route
            path="/operations/overview"
            element={<OperationsOverviewPage section="students_papers" />}
          />
          <Route path="/operations/reviews" element={<OperationsOverviewPage section="reviews" />} />
          <Route
            path="/operations/assessments"
            element={<OperationsOverviewPage section="assessments" />}
          />
          <Route path="/operations/admin" element={<OperationsOverviewPage section="admin" />} />
          <Route path="/operations/analytics" element={<StaffAnalyticsPage />} />
          <Route path="/operations/feedback" element={<StaffFeedbackPage />} />
          <Route path="/operations/interviews" element={<StaffInterviewsPage />} />
          <Route path="/operations/examinations" element={<StaffExaminationsPage />} />
          <Route
            path="/operations/examinations/:attemptId"
            element={<StaffExaminationDossierPage />}
          />
          <Route path="/operations/appeals" element={<StaffAppealsPage />} />
          <Route path="/operations/appeals/:appealId" element={<StaffAppealDossierPage />} />
          <Route path="/operations/profile" element={<StaffProfilePage />} />
          <Route path="/dev/gemini-live-lab" element={<GeminiLiveLabPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
      <CookieConsentBanner />
      <PwaInstallPrompt />
      <PwaUpdateToast />
    </>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
