import { Download, PlusSquare, Share, Smartphone, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { isProtectedPwaRoute } from "../../lib/pwa/registerServiceWorker";
import { MobileSheet } from "./MobileSheet";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_STORAGE_KEY = "exavya_pwa_install_dismissed_at";
const DISMISS_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

export function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  const displayModeStandalone =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches;
  const iosStandalone = Boolean((window.navigator as { standalone?: boolean }).standalone);
  return displayModeStandalone || iosStandalone;
}

export function isIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  const isIos = /iphone|ipad|ipod/i.test(ua);
  const isSafari = /safari/i.test(ua) && !/crios|fxios|edgios|opios/i.test(ua);
  return isIos && isSafari;
}

function isDismissedRecently(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    return Date.now() - ts < DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

function recordDismissal(): void {
  try {
    window.localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
  } catch {
    // Ignore storage restriction errors
  }
}

/**
 * Mobile-only (<768px) PWA install prompt:
 * - Android / Chromium: captures `beforeinstallprompt` and shows a dismissible banner.
 * - iOS Safari: offers a clear Share -> Add to Home Screen guide inside a MobileSheet.
 * Strictly hidden in standalone mode, after dismissal (14 days), on tablet/desktop (>=768px),
 * and during active exams, live AI interviews, or companion sessions.
 */
export function PwaInstallPrompt() {
  const location = useLocation();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState<boolean>(() => isStandaloneMode());
  const [dismissed, setDismissed] = useState<boolean>(() => isDismissedRecently());
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  const showIosOffer = isIosSafari() && !installed && !dismissed;

  useEffect(() => {
    if (installed) return;

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      if (!isDismissedRecently()) {
        setDeferredPrompt(e as BeforeInstallPromptEvent);
      }
    };
    const onAppInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setIosGuideOpen(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, [installed]);

  const handleDismiss = () => {
    recordDismissal();
    setDismissed(true);
    setDeferredPrompt(null);
    setIosGuideOpen(false);
  };

  const handleAndroidInstall = async () => {
    if (!deferredPrompt) return;
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setInstalled(true);
      } else {
        handleDismiss();
      }
    } finally {
      setDeferredPrompt(null);
    }
  };

  if (installed || dismissed || isProtectedPwaRoute(location.pathname)) {
    return null;
  }

  const showAndroidBanner = Boolean(deferredPrompt);
  if (!showAndroidBanner && !showIosOffer) {
    return null;
  }

  // Lift above the candidate bottom tab bar when inside /candidate/* portal routes.
  const isCandidatePortal = location.pathname.startsWith("/candidate/");
  const bottomOffsetClass = isCandidatePortal
    ? "bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))]"
    : "bottom-[max(1rem,env(safe-area-inset-bottom,0px))]";

  return (
    <>
      <aside
        role="region"
        aria-label="Install Exavya app"
        data-testid={showAndroidBanner ? "pwa-install-banner-android" : "pwa-install-banner-ios"}
        className={`md:hidden fixed left-3 right-3 ${bottomOffsetClass} z-[45] rounded-2xl border border-[#DBEAFE] bg-white/95 backdrop-blur-md p-3.5 shadow-[0_12px_32px_rgba(23,43,77,0.14)] flex items-center gap-3`}
      >
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#1877F2]">
          <Smartphone className="h-5 w-5" aria-hidden="true" />
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-[#172B4D]">Install Exavya</p>
          <p className="text-[11px] text-[#5B6779] leading-snug">
            {showAndroidBanner
              ? "Add Exavya to your home screen for fast app-like access."
              : "Add Exavya to your iPhone Home Screen from Safari."}
          </p>
        </div>

        {showAndroidBanner ? (
          <button
            type="button"
            onClick={() => void handleAndroidInstall()}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#1877F2] px-3.5 text-xs font-semibold text-white hover:bg-[#1565D8] transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Install</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setIosGuideOpen(true)}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#1877F2] px-3 text-xs font-semibold text-white hover:bg-[#1565D8] transition-colors cursor-pointer"
          >
            <span>How to install</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss install prompt"
          className="inline-flex h-11 w-11 -mr-1.5 shrink-0 items-center justify-center rounded-full text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#172B4D] transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </aside>

      <MobileSheet
        open={iosGuideOpen}
        title="Add Exavya to Home Screen"
        onClose={() => setIosGuideOpen(false)}
        testId="pwa-ios-install-sheet"
      >
        <div className="px-5 py-4 space-y-4">
          <p className="text-sm text-[#475569] leading-relaxed">
            Install Exavya on your iPhone for full-screen, app-like access straight from your Home Screen.
          </p>

          <ol className="space-y-3">
            <li className="flex items-start gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#1877F2]">
                <Share className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="text-xs text-[#172B4D]">
                <p className="font-semibold">1. Tap the Share button</p>
                <p className="mt-0.5 text-[#5B6779]">
                  Look for the Share icon in Safari&apos;s toolbar at the bottom of your screen.
                </p>
              </div>
            </li>

            <li className="flex items-start gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#1877F2]">
                <PlusSquare className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="text-xs text-[#172B4D]">
                <p className="font-semibold">2. Select &ldquo;Add to Home Screen&rdquo;</p>
                <p className="mt-0.5 text-[#5B6779]">
                  Scroll down in the Share menu and tap <strong>Add to Home Screen</strong>.
                </p>
              </div>
            </li>

            <li className="flex items-start gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#1877F2] text-xs font-bold">
                3
              </span>
              <div className="text-xs text-[#172B4D]">
                <p className="font-semibold">3. Tap &ldquo;Add&rdquo;</p>
                <p className="mt-0.5 text-[#5B6779]">
                  Confirm in the top-right corner. Exavya will appear on your Home Screen.
                </p>
              </div>
            </li>
          </ol>

          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={handleDismiss}
              className="min-h-[44px] flex-1 rounded-xl border border-[#CBD5E1] bg-white px-4 text-xs font-medium text-[#475569] hover:bg-[#F8FAFC] cursor-pointer"
            >
              Not now
            </button>
            <button
              type="button"
              onClick={() => setIosGuideOpen(false)}
              className="min-h-[44px] flex-1 rounded-xl bg-[#1877F2] px-4 text-xs font-semibold text-white hover:bg-[#1565D8] cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      </MobileSheet>
    </>
  );
}
