import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  StaffExaminationDossierPage,
  type CandidateDossierResponse,
} from "../features/operations/StaffExaminationDossierPage";
import {
  StaffExaminationsPage,
  type ExaminationAttemptsResponse,
} from "../features/operations/StaffExaminationsPage";

const mockApi = vi.fn();

vi.mock("../lib/api/client", async () => {
  const actual = await vi.importActual<typeof import("../lib/api/client")>("../lib/api/client");
  return {
    ...actual,
    apiRequest: (...args: unknown[]) => mockApi(...args),
  };
});

vi.mock("../lib/auth/useAuth", () => ({
  useMe: () => ({
    data: {
      user_id: "staff-1",
      email: "proctor@exavya.edu",
      full_name: "Dr. Rao",
      roles: ["PROCTOR"],
      permissions: ["proctoring:review", "exam:manage"],
    },
  }),
  useLogout: () => async () => {},
}));

function renderWithQuery(ui: React.ReactElement, initialPath = "/operations/examinations") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/operations/examinations" element={ui} />
          <Route path="/operations/examinations/:attemptId" element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Phase 3 Staff Examination Management & Dossier", () => {
  beforeEach(() => {
    mockApi.mockReset();
  });

  it("renders Examination Management dashboard with summary metrics and rows", async () => {
    const sampleList: ExaminationAttemptsResponse = {
      summary: {
        total_attempts: 12,
        completed_attempts: 9,
        pending_review: 3,
        under_review: 2,
        additional_info_requested: 1,
        reviewed_cases: 4,
      },
      items: [
        {
          attempt_id: "att-101",
          candidate_user_id: "cand-1",
          candidate_name: "Riya Sharma",
          candidate_email: "riya@example.edu",
          institution_id: "inst-1",
          institution_name: "IIT Patna",
          programme: "MBA",
          assessment_id: "asg-1",
          assessment_title: "GenAI Midterm",
          subject_name: "Decision Science",
          started_at: "2026-12-25T10:00:00Z",
          submitted_at: "2026-12-25T10:25:00Z",
          duration_seconds: 1500,
          status: "UNDER_REVIEW",
          score: 16,
          max_score: 20,
          warning_count: 3,
          evidence_count: 2,
          evidence_available_count: 1,
          evidence_failed_count: 1,
          review_case_id: "rc-1",
          review_status: "OPEN",
          review_decision: null,
        },
      ],
      total: 1,
      page: 1,
      page_size: 15,
      total_pages: 1,
    };

    mockApi.mockResolvedValueOnce(sampleList);
    renderWithQuery(<StaffExaminationsPage />);

    expect(await screen.findByText("Riya Sharma")).toBeInTheDocument();
    expect(screen.getByText("GenAI Midterm")).toBeInTheDocument();
    expect(screen.getByText("1 Snapshot(s)")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Dossier" })).toHaveAttribute(
      "href",
      "/operations/examinations/att-101",
    );
  });

  it("renders Candidate Examination Dossier with unavailable evidence state and review confirmation", async () => {
    const sampleDossier: CandidateDossierResponse = {
      overview: {
        attempt_id: "att-101",
        candidate_user_id: "cand-1",
        candidate_name: "Riya Sharma",
        candidate_email: "riya@example.edu",
        institution_name: "IIT Patna",
        programme: "MBA",
        assessment_id: "asg-1",
        assessment_title: "GenAI Midterm",
        subject_name: "Decision Science",
        started_at: "2026-12-25T10:00:00Z",
        submitted_at: "2026-12-25T10:25:00Z",
        duration_seconds: 1500,
        status: "UNDER_REVIEW",
        submission_reason: "WARNING_THRESHOLD_REACHED",
        warning_count: 3,
        review_status: "OPEN",
      },
      results: {
        score: 16,
        max_score: 20,
        correct_count: 8,
        incorrect_count: 2,
        unanswered_count: 0,
        release_status: "PENDING_RELEASE",
        questions: [],
      },
      timeline: [
        {
          id: "evt-1",
          category: "CV_DETECTION",
          event_type: "PHONE_LIKE_OBJECT",
          source: "CV_MODEL",
          timestamp: "2026-12-25T10:05:00Z",
          confidence: 0.89,
          camera_source: "LAPTOP",
          warning_number: 1,
          evidence_status: "FAILED",
          detail: "Warning 1 issued",
        },
      ],
      evidence_gallery: [
        {
          evidence_id: "ev-missing",
          event_id: "evt-1",
          evidence_type: "PHONE_DETECTION",
          confidence: 0.89,
          camera_source: "LAPTOP",
          captured_at: "2026-12-25T10:05:00Z",
          received_at: "2026-12-25T10:05:01Z",
          width: 640,
          height: 480,
          size_bytes: 0,
          storage_status: "FAILED",
          review_status: "PENDING",
          reviewer_id: null,
          reviewed_at: null,
          incident_number: 1,
        },
      ],
      device_session: {
        camera_state: "READY",
        microphone_state: "READY",
        browser_mode: "BROWSER_ONLY",
        camera_disconnect_count: 0,
        fullscreen_exit_count: 1,
        visibility_hidden_count: 0,
      },
      review_and_appeals: {
        case_id: "rc-1",
        priority: "HIGH",
        status: "OPEN",
        assigned_reviewer_id: null,
        decision: null,
        decision_reason: null,
        reviewed_at: null,
        created_at: "2026-12-25T10:25:00Z",
        history: [],
        appeals: [],
      },
    };

    mockApi.mockResolvedValueOnce(sampleDossier);
    renderWithQuery(<StaffExaminationDossierPage />, "/operations/examinations/att-101");

    expect(await screen.findByText(/Riya Sharma — GenAI Midterm/i)).toBeInTheDocument();
    expect(screen.getByText("Evidence snapshot unavailable")).toBeInTheDocument();
    expect(screen.getByText("PHONE_LIKE_OBJECT")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Reviewer Explanation/i), {
      target: { value: "False positive reflection observed." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Dismissed / False Positive" }));
    expect(screen.getByText("Confirm Human Review Action")).toBeInTheDocument();
  });
});
