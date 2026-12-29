import { Cookie, ShieldCheck, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  CONSENT_POLICY_VERSION,
  useCookieConsent,
} from "../../lib/consent/cookieConsent";
import { Button } from "../ui/Button";

function isProtectedSessionRoute(pathname: string): boolean {
  return (
    pathname.startsWith("/candidate/exam/") ||
    pathname === "/candidate/interview" ||
    pathname.startsWith("/companion/")
  );
}

export function CookieConsentBanner() {
  const location = useLocation();
  const {
    consent,
    hasDecided,
    analyticsEnabled,
    settingsOpen,
    setSettingsOpen,
    acceptAll,
    rejectAnalytics,
    savePreferences,
  } = useCookieConsent();
  const [draftAnalytics, setDraftAnalytics] = useState<boolean>(false);

  // Sync draft toggle whenever settings modal opens; never pre-tick before consent.
  useEffect(() => {
    if (settingsOpen) {
      setDraftAnalytics(consent?.analytics === true);
    }
  }, [settingsOpen, consent]);

  useEffect(() => {
    if (!settingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSettingsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [settingsOpen, setSettingsOpen]);

  const suppressBanner = isProtectedSessionRoute(location.pathname);
  const showBanner = !hasDecided && !settingsOpen && !suppressBanner;

  return (
    <>
      {showBanner && (
        <div
          role="region"
          aria-label="Cookie consent"
          data-testid="cookie-consent-banner"
          className="fixed inset-x-0 bottom-0 z-50 p-3 sm:p-4 pointer-events-none"
        >
          <div className="pointer-events-auto mx-auto max-w-4xl rounded-2xl border border-[#CBD5E1] bg-white p-4 sm:p-5 shadow-[0_12px_36px_rgba(23,43,77,0.16)]">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-start gap-3 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#DBEAFE] bg-[#F5F8FF] text-[#1877F2]">
                  <Cookie className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0 space-y-1">
                  <p className="text-xs sm:text-sm leading-relaxed text-[#172B4D]">
                    Your privacy matters. We use essential cookies to keep you signed in and protect
                    exams. With your permission, we also use analytics to improve Exavya. We
                    don&apos;t use advertising cookies.
                  </p>
                  <p className="text-[11px] text-[#5B6779]">
                    Read our{" "}
                    <Link to="/cookies" className="font-medium text-[#1877F2] hover:underline">
                      Cookie Policy
                    </Link>{" "}
                    or{" "}
                    <Link to="/privacy" className="font-medium text-[#1877F2] hover:underline">
                      Privacy Policy
                    </Link>
                    .
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 shrink-0 md:w-auto">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="whitespace-nowrap border-[#172B4D]/25 text-[#172B4D] font-semibold"
                  onClick={rejectAnalytics}
                >
                  Reject analytics
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="whitespace-nowrap border-[#172B4D]/25 text-[#172B4D] font-semibold"
                  onClick={() => setSettingsOpen(true)}
                >
                  Customize
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  className="whitespace-nowrap font-semibold"
                  onClick={acceptAll}
                >
                  Accept all
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {settingsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cookie-settings-title"
          data-testid="cookie-settings-modal"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0F172A]/50 backdrop-blur-[2px] p-4"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="relative w-full max-w-lg rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              aria-label="Close cookie settings"
              onClick={() => setSettingsOpen(false)}
              className="absolute right-4 top-4 rounded-lg p-1.5 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#172B4D] transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="flex items-start gap-3 pr-6">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#DBEAFE] bg-[#F5F8FF] text-[#1877F2]">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 id="cookie-settings-title" className="text-lg font-bold text-[#172B4D]">
                  Cookie Settings
                </h2>
                <p className="text-xs leading-relaxed text-[#5B6779]">
                  Manage your privacy preferences. Policy version {CONSENT_POLICY_VERSION}. We never
                  use advertising cookies.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {/* Essential */}
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#172B4D]">
                      Essential cookies &amp; storage
                    </span>
                    <span className="rounded-full bg-[#E8F0FE] px-2 py-0.5 text-[10px] font-semibold text-[#1877F2]">
                      Always on
                    </span>
                  </div>
                  <p className="text-xs text-[#5B6779] leading-relaxed">
                    Required for login sessions, CSRF protection, rate limiting, phone companion
                    camera pairing, chunk recovery, and remembering your consent choice.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked
                  disabled
                  aria-label="Essential cookies (always enabled)"
                  className="mt-1 h-4 w-4 shrink-0 accent-[#1877F2] opacity-60 cursor-not-allowed"
                />
              </div>

              {/* Analytics */}
              <label className="rounded-xl border border-[#E2E8F0] bg-white p-4 flex items-start justify-between gap-4 cursor-pointer hover:border-[#1877F2]/40 transition-colors">
                <div className="space-y-1">
                  <span className="text-sm font-semibold text-[#172B4D]">Analytics (optional)</span>
                  <p className="text-xs text-[#5B6779] leading-relaxed">
                    Allows visitor tracking using FingerprintJS (with monitoring disabled) to record
                    visited paths and help staff view aggregate portal traffic. Off by default.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={draftAnalytics}
                  onChange={(e) => setDraftAnalytics(e.target.checked)}
                  data-testid="analytics-consent-checkbox"
                  aria-label="Allow optional analytics"
                  className="mt-1 h-4 w-4 shrink-0 accent-[#1877F2] cursor-pointer"
                />
              </label>
            </div>

            <div className="text-xs text-[#5B6779]">
              Current choice:{" "}
              <strong className="text-[#172B4D]">
                {consent === null
                  ? "Not set yet"
                  : analyticsEnabled
                    ? "Analytics allowed"
                    : "Analytics rejected"}
              </strong>{" "}
              ·{" "}
              <Link
                to="/cookies"
                onClick={() => setSettingsOpen(false)}
                className="font-medium text-[#1877F2] hover:underline"
              >
                View Cookie Policy
              </Link>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <Button type="button" variant="secondary" size="sm" onClick={rejectAnalytics}>
                {analyticsEnabled ? "Withdraw analytics" : "Reject analytics"}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => savePreferences(draftAnalytics)}
              >
                Save preferences
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
