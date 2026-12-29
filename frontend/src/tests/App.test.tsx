import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../app/App";
import { AuthCarousel } from "../components/auth/AuthCarousel";
import { ExavyaLoader } from "../components/brand/ExavyaLoader";
import { ExavyaLogo } from "../components/brand/ExavyaLogo";
import { Button } from "../components/ui/Button";
import { PasswordField } from "../components/ui/PasswordField";
import { type AttemptState, ExamWorkspacePage } from "../features/exam/ExamWorkspacePage";

function renderRoute(initialEntry: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Exavya Brand, Auth Carousel, Live Exam & Accessibility", () => {
  it("renders ExavyaLogo variants and accessible ExavyaLoader", () => {
    render(
      <div>
        <ExavyaLogo variant="full" />
        <ExavyaLogo variant="mark" />
        <ExavyaLoader label="Loading Exavya" />
      </div>,
    );
    expect(screen.getByText("exavya")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Loading Exavya");
  });

  it("renders primary Button with Blue Liquid-Glass styling", () => {
    render(<Button variant="primary">Open Candidate Portal</Button>);
    const btn = screen.getByRole("button", { name: "Open Candidate Portal" });
    expect(btn.className).toContain("btn-liquid-glass");
  });

  it("rotates AuthCarousel manually across all 3 slides with accessible dot controls", () => {
    render(<AuthCarousel />);
    expect(screen.getByText("Your skills deserve a fair assessment.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show slide 2 of 3" }));
    expect(screen.getByText("Build confidence, one subject at a time.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show slide 3 of 3" }));
    expect(screen.getByText("Know what to expect before you begin.")).toBeInTheDocument();
  });

  it("toggles PasswordField visibility accessibly", () => {
    render(<PasswordField label="Password" />);
    const input = screen.getByLabelText("Password") as HTMLInputElement;
    expect(input.type).toBe("password");

    const toggle = screen.getByRole("button", { name: "Show password" });
    fireEvent.click(toggle);
    expect(input.type).toBe("text");
    expect(screen.getByRole("button", { name: "Hide password" })).toBeInTheDocument();
  });

  it("renders Sign In with I accept gate, Back to website link, and Sign Up without role/admin fields", async () => {
    renderRoute("/login");
    expect(
      await screen.findByRole("heading", { name: "Welcome back" }, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(screen.getByText(/I accept the/i)).toBeInTheDocument();
    expect(screen.getByText("Back to website")).toBeInTheDocument();
    expect(screen.getByText("Your skills deserve a fair assessment.")).toBeInTheDocument();

    cleanup();
    renderRoute("/register");
    expect(
      await screen.findByRole(
        "heading",
        { name: "Create your candidate account" },
        { timeout: 4000 },
      ),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/role/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/admin/i)).not.toBeInTheDocument();
  });

  it("renders Terms, Security, Accessibility, and Support pages cleanly", async () => {
    renderRoute("/terms");
    expect(
      await screen.findByRole("heading", { name: /Terms of Use/i }, { timeout: 4000 }),
    ).toBeInTheDocument();

    cleanup();
    renderRoute("/security");
    expect(
      await screen.findByRole("heading", { name: /Security Architecture/i }, { timeout: 4000 }),
    ).toBeInTheDocument();

    cleanup();
    renderRoute("/accessibility");
    expect(
      await screen.findByRole("heading", { name: /Accessibility Statement/i }, { timeout: 4000 }),
    ).toBeInTheDocument();

    cleanup();
    renderRoute("/support");
    expect(
      await screen.findByRole("heading", { name: /Help & Support/i }, { timeout: 4000 }),
    ).toBeInTheDocument();
  });

  it("renders Live Exam workspace without marketing nav and shows server countdown", () => {
    const sampleState: AttemptState = {
      attempt_id: "att-1",
      assignment_id: "asg-1",
      status: "IN_PROGRESS",
      started_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 1200_000).toISOString(),
      server_now: new Date().toISOString(),
      seconds_remaining: 1200,
      warning_count: 0,
      questions: [
        {
          attempt_question_id: "aq-1",
          position: 1,
          question_type: "SINGLE_CHOICE_MCQ",
          stem_json: { text: "Which data structure uses LIFO?" },
          marks_snapshot: 1,
          options: [
            { option_id: "o-1", option_key: "A", content_json: { text: "Queue" }, display_position: 1 },
            { option_id: "o-2", option_key: "B", content_json: { text: "Stack" }, display_position: 2 },
          ],
          selected_option_id: null,
          revision_no: 0,
        },
      ],
    };
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <ExamWorkspacePage initialState={sampleState} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByText("Which data structure uses LIFO?")).toBeInTheDocument();
    expect(screen.getByText("20:00")).toBeInTheDocument();
    expect(screen.queryByText("How it works")).not.toBeInTheDocument();
  });

  it("renders EditorialCollectionCards with white dots, reduced-motion safety, and Escape modal close", async () => {
    const { fireEvent } = await import("@testing-library/react");
    const { EditorialCollectionCards } = await import("../features/public/EditorialCollectionCards");

    const origMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    const onStart = vi.fn();
    render(
      <MemoryRouter>
        <EditorialCollectionCards onStartInterview={onStart} />
      </MemoryRouter>,
    );

    expect(screen.getByText("Your experience, understood.")).toBeInTheDocument();
    expect(screen.getByText("A conversation that adapts.")).toBeInTheDocument();
    expect(screen.getByText("Feedback with evidence.")).toBeInTheDocument();
    expect(screen.getByTestId("white-dots-arc")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Your experience, understood\./i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    window.matchMedia = origMatchMedia;
  });

  it("displays pending-release submission acknowledgement without expecting unreleased score", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          attempt_id: "att-submit-1",
          status: "SUBMITTED",
          release_status: "PENDING_RELEASE",
          result_available: false,
          message:
            "Your assessment has been submitted. The result will be available after official release.",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const sampleState: AttemptState = {
      attempt_id: "att-submit-1",
      assignment_id: "asg-1",
      status: "IN_PROGRESS",
      started_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 1200_000).toISOString(),
      server_now: new Date().toISOString(),
      seconds_remaining: 1200,
      warning_count: 0,
      questions: [
        {
          attempt_question_id: "aq-1",
          position: 1,
          question_type: "SINGLE_CHOICE_MCQ",
          stem_json: { text: "What is 2 + 2?" },
          marks_snapshot: 1,
          options: [
            { option_id: "o-1", option_key: "A", content_json: { text: "4" }, display_position: 1 },
          ],
          selected_option_id: "o-1",
          revision_no: 1,
        },
      ],
    };

    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <ExamWorkspacePage initialState={sampleState} />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Submit test" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm Submit" }));
    expect(
      await screen.findByText(
        "Your assessment has been submitted. The result will be available after official release.",
      ),
    ).toBeInTheDocument();

    fetchMock.mockRestore();
  });
});
