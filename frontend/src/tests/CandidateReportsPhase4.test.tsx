import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { CandidateReportsPage } from "../features/candidate-dashboard/CandidateReportsPage";
import { StaffReportPublicationSection } from "../features/operations/StaffReportPublicationSection";

describe("Phase 4 Candidate Examination Reports & Staff Publication UI", () => {
  it("renders StaffReportPublicationSection with eligibility, evidence selection, draft & publish modal", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          eligibility: {
            eligible_for_publication: true,
            eligible_for_draft: true,
            blocking_reasons: [],
            attempt_status: "FINAL",
            release_status: "RELEASED",
            review_status: "CLOSED",
            review_decision: "CLEARED",
          },
          reports: [
            {
              id: "rep-1",
              attempt_id: "att-1",
              candidate_user_id: "cand-1",
              report_version: 1,
              report_status: "READY_FOR_PUBLICATION",
              pdf_sha256: "abc123",
              pdf_size_bytes: 2048,
              selected_evidence_ids: ["ev-1"],
              release_status_snapshot: "RELEASED",
              review_decision_snapshot: "CLEARED",
              staff_explanation_snapshot: "False positive.",
              publication_reason: null,
              revocation_reason: null,
              generated_at: new Date().toISOString(),
              published_at: null,
              superseded_at: null,
              revoked_at: null,
              retention_until: new Date().toISOString(),
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <StaffReportPublicationSection
            attemptId="att-1"
            evidenceGallery={[
              {
                evidence_id: "ev-1",
                event_id: "evt-1",
                evidence_type: "PHONE_DETECTION",
                confidence: 0.78,
                camera_source: "LAPTOP",
                captured_at: new Date().toISOString(),
                received_at: new Date().toISOString(),
                width: 640,
                height: 480,
                size_bytes: 12000,
                storage_status: "AVAILABLE",
                review_status: "DISMISSED",
                reviewer_id: null,
                reviewed_at: null,
                incident_number: 1,
              },
            ]}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Eligible for Publication")).toBeInTheDocument();
    expect(screen.getByText(/PHONE_DETECTION \(LAPTOP\)/i)).toBeInTheDocument();
    expect(screen.getByText("READY_FOR_PUBLICATION")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Preview PDF/i })).toHaveAttribute(
      "href",
      "/api/v1/staff/examination-attempts/att-1/reports/rep-1/preview",
    );

    fireEvent.click(screen.getByRole("button", { name: /Publish/i }));
    expect(
      await screen.findByText(/Confirm Official Report Publication \(v1\)/i),
    ).toBeInTheDocument();

    fetchMock.mockRestore();
  });

  it("renders CandidateReportsPage with published report, score visibility, and download link", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      if (url.includes("/candidate/reports")) {
        return new Response(
          JSON.stringify([
            {
              id: "rep-pub-1",
              attempt_id: "att-1",
              assessment_title: "Systems Architecture Midterm",
              subject_name: "Computer Science",
              attempt_date: new Date().toISOString(),
              report_version: 2,
              report_status: "PUBLISHED",
              published_at: new Date().toISOString(),
              review_decision: "CLEARED",
              staff_explanation: "Verified reflection on glasses.",
              release_status: "RELEASED",
              score: 18.5,
              max_score: 20,
              pdf_sha256: "deadbeef1234",
              pdf_size_bytes: 4096,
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
      return new Response(JSON.stringify({ user_id: "u1", email: "c@example.edu", roles: ["CANDIDATE"] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <CandidateReportsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Systems Architecture Midterm")).toBeInTheDocument();
    expect(screen.getByText("PUBLISHED · v2")).toBeInTheDocument();
    expect(screen.getByText("18.5 / 20")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Download PDF/i })).toHaveAttribute(
      "href",
      "/api/v1/candidate/reports/rep-pub-1/download",
    );

    fetchMock.mockRestore();
  });
});
