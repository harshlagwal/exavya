import { useEffect, useState } from "react";

export const CONSENT_STORAGE_KEY = "exavya_cookie_consent";
export const CONSENT_POLICY_VERSION = "1.0";
export const CONSENT_LAST_UPDATED = "2026-12-27";

export interface CookieConsentRecord {
  version: string;
  analytics: boolean;
  updatedAt: string;
}

const CONSENT_CHANGED_EVENT = "exavya:cookie-consent-changed";
const OPEN_SETTINGS_EVENT = "exavya:open-cookie-settings";

type AnalyticsResetListener = () => void;
const analyticsResetListeners = new Set<AnalyticsResetListener>();

export function registerAnalyticsResetListener(fn: AnalyticsResetListener): () => void {
  analyticsResetListeners.add(fn);
  return () => {
    analyticsResetListeners.delete(fn);
  };
}

function safeParseRecord(raw: string | null): CookieConsentRecord | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CookieConsentRecord>;
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      typeof parsed.version !== "string" ||
      typeof parsed.analytics !== "boolean" ||
      typeof parsed.updatedAt !== "string"
    ) {
      return null;
    }
    return {
      version: parsed.version,
      analytics: parsed.analytics,
      updatedAt: parsed.updatedAt,
    };
  } catch {
    return null;
  }
}

export function getStoredConsent(): CookieConsentRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const rec = safeParseRecord(window.localStorage.getItem(CONSENT_STORAGE_KEY));
    if (!rec || rec.version !== CONSENT_POLICY_VERSION) return null;
    return rec;
  } catch {
    return null;
  }
}

export function hasAnalyticsConsent(): boolean {
  const rec = getStoredConsent();
  return Boolean(rec && rec.version === CONSENT_POLICY_VERSION && rec.analytics === true);
}

function clearAnalyticsStorage(): void {
  if (typeof window === "undefined") return;
  for (const listener of analyticsResetListeners) {
    try {
      listener();
    } catch {
      // ignore listener failures
    }
  }
  try {
    // Clear any leftover analytics keys while keeping essential & consent choice intact.
    for (const store of [window.localStorage, window.sessionStorage]) {
      const toRemove: string[] = [];
      for (let i = 0; i < store.length; i += 1) {
        const key = store.key(i);
        if (!key || key === CONSENT_STORAGE_KEY) continue;
        if (key.startsWith("exavya_analytics") || key.startsWith("fpjs")) {
          toRemove.push(key);
        }
      }
      for (const key of toRemove) {
        store.removeItem(key);
      }
    }
  } catch {
    // ignore storage access errors
  }
}

export function saveCookieConsent(analytics: boolean): CookieConsentRecord {
  const record: CookieConsentRecord = {
    version: CONSENT_POLICY_VERSION,
    analytics,
    updatedAt: new Date().toISOString(),
  };

  if (!analytics) {
    clearAnalyticsStorage();
  }

  if (typeof window !== "undefined") {
    try {
      // Always persist the user's choice (including rejected/withdrawn) so we don't re-prompt.
      window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(record));
    } catch {
      // ignore storage errors (e.g. private browsing restrictions)
    }
    window.dispatchEvent(new CustomEvent<CookieConsentRecord>(CONSENT_CHANGED_EVENT, { detail: record }));
  }

  return record;
}

export function withdrawAnalyticsConsent(): CookieConsentRecord {
  return saveCookieConsent(false);
}

export function openCookieSettings(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT));
}

export function useCookieConsent() {
  const [consent, setConsent] = useState<CookieConsentRecord | null>(() => getStoredConsent());
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    const onChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<CookieConsentRecord>).detail;
      setConsent(detail ?? getStoredConsent());
    };
    const onOpenSettings = () => setSettingsOpen(true);
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === CONSENT_STORAGE_KEY) {
        const next = getStoredConsent();
        if (!next?.analytics) clearAnalyticsStorage();
        setConsent(next);
      }
    };

    window.addEventListener(CONSENT_CHANGED_EVENT, onChanged);
    window.addEventListener(OPEN_SETTINGS_EVENT, onOpenSettings);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CONSENT_CHANGED_EVENT, onChanged);
      window.removeEventListener(OPEN_SETTINGS_EVENT, onOpenSettings);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  return {
    consent,
    hasDecided: consent !== null,
    analyticsEnabled: consent?.analytics === true,
    settingsOpen,
    setSettingsOpen,
    acceptAll: () => {
      saveCookieConsent(true);
      setSettingsOpen(false);
    },
    rejectAnalytics: () => {
      withdrawAnalyticsConsent();
      setSettingsOpen(false);
    },
    savePreferences: (analytics: boolean) => {
      saveCookieConsent(analytics);
      setSettingsOpen(false);
    },
  };
}
