import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { CandidateAppealsPage } from "../features/candidate-dashboard/CandidateAppealsPage";
import { StaffAppealDossierPage } from "../features/operations/StaffAppealDossierPage";
import { StaffAppealsPage } from "../features/operations/StaffAppealsPage";

describe("Phase 5 Candidate & Staff Appeals UI", () => {
  it("renders CandidateAppealsPage with published report selection and info request response", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.includes("/candidate/appeals/detailed")) {
        return new Response(
          JSON.stringify([
            {
              id: "ap-1",
              attempt_id: "att-1",
              report_id: "rep-1",
              report_version: 1,
              assessment_title: "Operating Systems",
              appeal_category: "INCORRECT_PROCTORING_DETECTION",
              reason: "Monitor glare triggered a false alert.",
              incident_references: ["INC-001"],
              status: "REQUEST_MORE_INFORMATION",
              decision: null,
              decision_explanation: null,
              info_request_prompt: "Please clarify your desk lighting.",
              candidate_additional_info: null,
              status_history: [],
              resolved_at: null,
              created_at: new Date().toISOString(),
              deadline_note:
                "No fixed appeal submission deadline is currently configured by the institution.",
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/candidate/reports")) {
        return new Response(
          JSON.stringify([
            {
              id: "rep-1",
              attempt_id: "att-1",
              assessment_title: "Operating Systems",
              subject_name: "CS",
              attempt_date: new Date().toISOString(),
              report_version: 1,
              report_status: "PUBLISHED",
              published_at: new Date().toISOString(),
              review_decision: "CONFIRMED_VIOLATION",
              staff_explanation: null,
              release_status: "RELEASED",
              score: 14,
              max_score: 20,
              pdf_sha256: "abc",
              pdf_size_bytes: 1024,
              selected_evidence_count: 1,
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/candidate/notifications")) {
        return new Response(JSON.stringify({ unread_count: 0, items: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({ user_id: "u1", email: "c@example.edu", roles: ["CANDIDATE"] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <CandidateAppealsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText(/Operating Systems \(Report v1\)/i)).toBeInTheDocument();
    expect(screen.getByText("Please clarify your desk lighting.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Submit Clarification/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Submit Appeal/i })).toBeInTheDocument();

    fetchMock.mockRestore();
  });

  it("renders StaffAppealsPage queue metrics and StaffAppealDossierPage decision modal", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.includes("/staff/appeals?")) {
        return new Response(
          JSON.stringify({
            summary: {
              total_appeals: 3,
              newly_submitted: 1,
              under_review: 1,
              awaiting_info: 0,
              resolved: 1,
              overturned: 1,
            },
            total: 1,
            page: 1,
            page_size: 20,
            items: [
              {
                appeal_id: "ap-10",
                attempt_id: "att-10",
                report_id: "rep-10",
                report_version: 1,
                candidate_user_id: "u-10",
                candidate_name: "Asha Verma",
                candidate_email: "asha@example.edu",
                assessment_title: "Algorithms Final",
                appeal_category: "TECHNICAL_ISSUE",
                status: "UNDER_REVIEW",
                decision: null,
                assigned_reviewer_id: null,
                submitted_at: new Date().toISOString(),
                resolved_at: null,
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/staff/appeals/ap-10")) {
        return new Response(
          JSON.stringify({
            appeal: {
              id: "ap-10",
              attempt_id: "att-10",
              report_id: "rep-10",
              report_version: 1,
              assessment_title: "Algorithms Final",
              appeal_category: "TECHNICAL_ISSUE",
              reason: "Camera disconnected momentarily.",
              incident_references: [],
              status: "UNDER_REVIEW",
              decision: null,
              decision_explanation: null,
              info_request_prompt: null,
              candidate_additional_info: null,
              status_history: [],
              resolved_at: null,
              created_at: new Date().toISOString(),
              deadline_note: "No fixed deadline",
            },
            candidate_name: "Asha Verma",
            candidate_email: "asha@example.edu",
            assessment_title: "Algorithms Final",
            subject_name: "Computer Science",
            attempt_status: "FINAL",
            published_report_status: "PUBLISHED",
            published_report_at: new Date().toISOString(),
            published_report_sha256: "abc",
            original_review_case_id: "rc-1",
            original_review_status: "CLOSED",
            original_review_decision: "CONFIRMED_VIOLATION",
            original_review_reason: "Phone detected",
            original_reviewed_at: new Date().toISOString(),
            result_release_status: "RELEASED",
            result_score: 16,
            result_max_score: 20,
            proctoring_events: [],
            evidence_items: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({ user_id: "s1", email: "staff@example.edu", roles: ["PROCTOR"] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/operations/appeals"]}>
          <Routes>
            <Route path="/operations/appeals" element={<StaffAppealsPage />} />
            <Route path="/operations/appeals/:appealId" element={<StaffAppealDossierPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Asha Verma")).toBeInTheDocument();
    expect(screen.getByText("Algorithms Final")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: /Inspect Appeal/i }));
    expect(await screen.findByText(/Original ReviewCase Decision:/i)).toBeInTheDocument();
    expect(screen.getByText(/CONFIRMED_VIOLATION/i)).toBeInTheDocument();

    fetchMock.mockRestore();
  });
});
