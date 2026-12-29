import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FeedbackCard } from "../features/feedback/FeedbackCard";
import { PublicReviewsSection } from "../features/feedback/PublicReviewsSection";

const apiRequestMock = vi.fn();
vi.mock("../lib/api/client", () => ({
  apiRequest: (...args: unknown[]) => apiRequestMock(...args),
}));

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("Feedback & Public Reviews", () => {
  beforeEach(() => {
    apiRequestMock.mockReset();
  });

  it("renders all 5 accessible rating buttons, unticked permission, and non-scoring note", async () => {
    apiRequestMock.mockResolvedValueOnce(null);
    wrap(<FeedbackCard targetType="EXAM" targetId="attempt-1" />);

    expect(
      screen.getByText(/Your feedback does not affect your score or result\./i),
    ).toBeInTheDocument();
    for (const label of ["Very Poor", "Poor", "Good", "Very Good", "Excellent"]) {
      expect(screen.getByRole("radio", { name: label })).toBeInTheDocument();
    }

    const checkbox = screen.getByTestId("feedback-publish-checkbox") as HTMLInputElement;
    expect(checkbox.checked).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(screen.queryByRole("radiogroup", { name: "Overall rating" })).not.toBeInTheDocument();
  });

  it("hides PublicReviewsSection when visible is false (< 5 distinct candidates)", async () => {
    apiRequestMock.mockResolvedValueOnce({
      visible: false,
      average_rating: 0,
      total_ratings: 0,
      distinct_candidates: 3,
      reviews: [],
      has_more: false,
    });
    const { container } = wrap(<PublicReviewsSection />);
    await new Promise((r) => setTimeout(r, 20));
    expect(container.textContent).toBe("");
  });
});
