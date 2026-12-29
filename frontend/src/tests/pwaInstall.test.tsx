import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PwaInstallPrompt } from "../components/mobile/PwaInstallPrompt";

const ORIGINAL_UA = navigator.userAgent;

function createStorageMock() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    },
  };
}

describe("M5 PWA Install Prompt", () => {
  beforeEach(() => {
    Object.defineProperty(window, "localStorage", {
      value: createStorageMock(),
      configurable: true,
    });
    Object.defineProperty(window, "matchMedia", {
      value: vi.fn().mockReturnValue({ matches: false }),
      configurable: true,
    });
    Object.defineProperty(navigator, "userAgent", {
      value: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36",
      configurable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(navigator, "userAgent", {
      value: ORIGINAL_UA,
      configurable: true,
    });
    vi.restoreAllMocks();
  });

  it("shows Android install banner on beforeinstallprompt and respects dismissal", async () => {
    const promptFn = vi.fn().mockResolvedValue(undefined);
    render(
      <MemoryRouter initialEntries={["/candidate/dashboard"]}>
        <PwaInstallPrompt />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId("pwa-install-banner-android")).toBeNull();

    act(() => {
      const ev = new Event("beforeinstallprompt", { cancelable: true }) as Event & {
        prompt: () => Promise<void>;
        userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
      };
      ev.prompt = promptFn;
      ev.userChoice = Promise.resolve({ outcome: "dismissed" });
      window.dispatchEvent(ev);
    });

    expect(screen.getByTestId("pwa-install-banner-android")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Dismiss install prompt/i }));
    expect(screen.queryByTestId("pwa-install-banner-android")).toBeNull();
    expect(window.localStorage.getItem("exavya_pwa_install_dismissed_at")).toBeTruthy();
  });

  it("hides install prompt during active exams, live interviews, and companion sessions", () => {
    for (const route of [
      "/candidate/exam/attempt-123",
      "/candidate/interview",
      "/companion/pair-abc",
    ]) {
      Object.defineProperty(navigator, "userAgent", {
        value: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1",
        configurable: true,
      });
      const { unmount } = render(
        <MemoryRouter initialEntries={[route]}>
          <PwaInstallPrompt />
        </MemoryRouter>,
      );
      expect(screen.queryByTestId("pwa-install-banner-ios")).toBeNull();
      expect(screen.queryByTestId("pwa-install-banner-android")).toBeNull();
      unmount();
    }
  });

  it("shows iOS Safari guide sheet and hides when already in standalone mode", () => {
    Object.defineProperty(navigator, "userAgent", {
      value: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1",
      configurable: true,
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={["/"]}>
        <PwaInstallPrompt />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("pwa-install-banner-ios")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /How to install/i }));
    expect(screen.getByTestId("pwa-ios-install-sheet")).toBeTruthy();
    expect(screen.getAllByText(/Add to Home Screen/i).length).toBeGreaterThanOrEqual(1);
    unmount();

    Object.defineProperty(window, "matchMedia", {
      value: vi.fn().mockReturnValue({ matches: true }),
      configurable: true,
    });
    render(
      <MemoryRouter initialEntries={["/"]}>
        <PwaInstallPrompt />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId("pwa-install-banner-ios")).toBeNull();
  });
});
