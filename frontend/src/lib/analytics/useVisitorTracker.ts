import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { apiRequest } from "../api/client";
import {
  getStoredConsent,
  hasAnalyticsConsent,
  registerAnalyticsResetListener,
} from "../consent/cookieConsent";

let cachedVisitorId: string | null = null;

export function resetVisitorTracker(): void {
  cachedVisitorId = null;
}

// Clear in-memory FingerprintJS visitor ID whenever consent is rejected or withdrawn.
registerAnalyticsResetListener(resetVisitorTracker);

export function useVisitorTracker() {
  const location = useLocation();
  const lastLoggedPath = useRef<string | null>(null);
  const [analyticsAllowed, setAnalyticsAllowed] = useState<boolean>(() => hasAnalyticsConsent());

  useEffect(() => {
    const syncConsent = () => {
      const allowed = hasAnalyticsConsent();
      setAnalyticsAllowed(allowed);
      if (!allowed) {
        cachedVisitorId = null;
        lastLoggedPath.current = null;
      }
    };

    window.addEventListener("exavya:cookie-consent-changed", syncConsent);
    window.addEventListener("storage", syncConsent);
    return () => {
      window.removeEventListener("exavya:cookie-consent-changed", syncConsent);
      window.removeEventListener("storage", syncConsent);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!analyticsAllowed || !getStoredConsent()?.analytics) return;

    const currentPath = location.pathname;
    if (lastLoggedPath.current === currentPath) return;
    lastLoggedPath.current = currentPath;

    const roleScope = currentPath.startsWith("/operations")
      ? "STAFF"
      : currentPath.startsWith("/candidate")
        ? "CANDIDATE"
        : "PUBLIC";

    let cancelled = false;
    const track = async () => {
      try {
        if (!hasAnalyticsConsent()) return;
        if (!cachedVisitorId) {
          const FingerprintJS = (await import("@fingerprintjs/fingerprintjs")).default;
          const fp = await FingerprintJS.load({ monitoring: false });
          const result = await fp.get();
          if (cancelled || !hasAnalyticsConsent()) return;
          cachedVisitorId = result.visitorId;
        }
        if (cancelled || !cachedVisitorId || !hasAnalyticsConsent()) return;
        await apiRequest("/analytics/visit", {
          method: "POST",
          headers: {
            "X-Exavya-Analytics-Consent": "granted",
          },
          json: {
            visitor_id: cachedVisitorId,
            role_scope: roleScope,
            path: currentPath,
          },
        });
      } catch {
        // Non-blocking telemetry
      }
    };

    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => number })
      .requestIdleCallback;
    const cic = (window as unknown as { cancelIdleCallback?: (id: number) => void })
      .cancelIdleCallback;
    const timer = ric ? ric(() => void track()) : window.setTimeout(() => void track(), 800);

    return () => {
      cancelled = true;
      if (ric && cic) {
        cic(timer);
      } else if (!ric) {
        window.clearTimeout(timer);
      }
    };
  }, [location.pathname, analyticsAllowed]);
}
