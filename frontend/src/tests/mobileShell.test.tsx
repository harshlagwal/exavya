import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { MobileBottomNav } from "../components/mobile/MobileBottomNav";
import { MobileSheet } from "../components/mobile/MobileSheet";

describe("M2 Mobile Shell & Bottom Tab Bar", () => {
  it("renders all 5 primary tabs on standard candidate routes", () => {
    render(
      <MemoryRouter initialEntries={["/candidate/dashboard"]}>
        <MobileBottomNav onSignOut={vi.fn()} />
      </MemoryRouter>,
    );

    const nav = screen.getByTestId("mobile-bottom-nav");
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Home" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Exams" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Interview" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "History" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "More navigation options" })).toBeInTheDocument();
  });

  it("opens More sheet with all required items and calls Sign Out", () => {
    const onSignOut = vi.fn();
    render(
      <MemoryRouter initialEntries={["/candidate/dashboard"]}>
        <MobileBottomNav onSignOut={onSignOut} />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "More navigation options" }));
    expect(screen.getByTestId("mobile-more-sheet")).toBeInTheDocument();

    for (const label of [
      "Attempts & Results",
      "Examination Reports",
      "System Readiness",
      "Appeals & Reviews",
      "Profile & Institution",
      "Proctoring Policy",
      "Cookie Settings",
      "Sign Out",
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole("button", { name: "Sign Out" }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it("hides bottom navigation during active exams, live interviews, and companion sessions", () => {
    for (const route of ["/candidate/exam/att-1", "/candidate/interview", "/companion/123456"]) {
      const { unmount } = render(
        <MemoryRouter initialEntries={[route]}>
          <MobileBottomNav onSignOut={vi.fn()} />
        </MemoryRouter>,
      );
      expect(screen.queryByTestId("mobile-bottom-nav")).not.toBeInTheDocument();
      unmount();
    }
  });

  it("closes MobileSheet on Escape key", () => {
    const onClose = vi.fn();
    render(
      <MobileSheet open title="Notifications" onClose={onClose}>
        <p>Empty</p>
      </MobileSheet>,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
