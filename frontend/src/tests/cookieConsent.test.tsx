import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CookieConsentBanner } from "../components/consent/CookieConsentBanner";
import { useVisitorTracker } from "../lib/analytics/useVisitorTracker";
import {
  CONSENT_POLICY_VERSION,
  CONSENT_STORAGE_KEY,
  getStoredConsent,
  hasAnalyticsConsent,
  saveCookieConsent,
  withdrawAnalyticsConsent,
} from "../lib/consent/cookieConsent";

const apiRequestMock = vi.fn().mockResolvedValue({ ok: true });
vi.mock("../lib/api/client", () => ({
  apiRequest: (...args: unknown[]) => apiRequestMock(...args),
}));

const fpGetMock = vi.fn().mockResolvedValue({ visitorId: "fp_test_12345" });
const fpLoadMock = vi.fn().mockResolvedValue({ get: fpGetMock });
vi.mock("@fingerprintjs/fingerprintjs", () => ({
  default: { load: (...args: unknown[]) => fpLoadMock(...args) },
}));

function TrackerHarness() {
  useVisitorTracker();
  return null;
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe("Cookie consent & analytics gating", () => {
  beforeEach(() => {
    Object.defineProperty(window, "localStorage", {
      value: createMemoryStorage(),
      configurable: true,
    });
    Object.defineProperty(window, "sessionStorage", {
      value: createMemoryStorage(),
      configurable: true,
    });
    apiRequestMock.mockClear();
    fpLoadMock.mockClear();
    fpGetMock.mockClear();
  });

  it("shows banner on first visit with all three buttons and no pre-ticked box", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <CookieConsentBanner />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("cookie-consent-banner")).toBeInTheDocument();
    expect(
      screen.getByText(/Your privacy matters\. We use essential cookies to keep you signed in/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Accept all" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reject analytics" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Customize" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Customize" }));
    const checkbox = screen.getByTestId("analytics-consent-checkbox") as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
  });

  it("does not load FingerprintJS or call /analytics/visit before consent", async () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <TrackerHarness />
        <CookieConsentBanner />
      </MemoryRouter>,
    );

    await new Promise((r) => setTimeout(r, 50));
    expect(fpLoadMock).not.toHaveBeenCalled();
    expect(apiRequestMock).not.toHaveBeenCalled();
  });

  it("persists rejection and blocks tracking after Reject analytics", async () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <TrackerHarness />
        <CookieConsentBanner />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Reject analytics" }));
    expect(screen.queryByTestId("cookie-consent-banner")).not.toBeInTheDocument();
    expect(hasAnalyticsConsent()).toBe(false);
    expect(getStoredConsent()?.analytics).toBe(false);
    expect(getStoredConsent()?.version).toBe(CONSENT_POLICY_VERSION);

    await new Promise((r) => setTimeout(r, 50));
    expect(fpLoadMock).not.toHaveBeenCalled();
    expect(apiRequestMock).not.toHaveBeenCalled();
  });

  it("loads FingerprintJS with monitoring: false and logs visit only after Accept all", async () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <TrackerHarness />
        <CookieConsentBanner />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Accept all" }));
    expect(hasAnalyticsConsent()).toBe(true);

    await waitFor(() => {
      expect(fpLoadMock).toHaveBeenCalledWith({ monitoring: false });
      expect(apiRequestMock).toHaveBeenCalledWith(
        "/analytics/visit",
        expect.objectContaining({
          method: "POST",
          headers: { "X-Exavya-Analytics-Consent": "granted" },
        }),
      );
    });
  });

  it("clears analytics storage on withdrawal while keeping rejected choice", () => {
    saveCookieConsent(true);
    window.localStorage.setItem("exavya_analytics_tmp", "1");
    window.sessionStorage.setItem("fpjs_cache", "1");
    window.sessionStorage.setItem("exavya_companion_code", "KEEPME");

    withdrawAnalyticsConsent();

    expect(hasAnalyticsConsent()).toBe(false);
    expect(getStoredConsent()?.analytics).toBe(false);
    expect(window.localStorage.getItem("exavya_analytics_tmp")).toBeNull();
    expect(window.sessionStorage.getItem("fpjs_cache")).toBeNull();
    expect(window.sessionStorage.getItem("exavya_companion_code")).toBe("KEEPME");
  });

  it("re-prompts when stored policy version does not match current version", () => {
    window.localStorage.setItem(
      CONSENT_STORAGE_KEY,
      JSON.stringify({ version: "0.9", analytics: true, updatedAt: "2025-01-01T00:00:00.000Z" }),
    );
    expect(getStoredConsent()).toBeNull();

    render(
      <MemoryRouter initialEntries={["/"]}>
        <CookieConsentBanner />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("cookie-consent-banner")).toBeInTheDocument();
  });

  it("hides the banner during active exam and AI interview routes", () => {
    const { rerender } = render(
      <MemoryRouter initialEntries={["/candidate/exam/abc-123"]}>
        <CookieConsentBanner />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId("cookie-consent-banner")).not.toBeInTheDocument();

    rerender(
      <MemoryRouter initialEntries={["/candidate/interview"]}>
        <CookieConsentBanner />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId("cookie-consent-banner")).not.toBeInTheDocument();
  });
});
