import { RefreshCw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  PWA_UPDATE_EVENT,
  applyServiceWorkerUpdate,
  getWaitingServiceWorker,
  isProtectedPwaRoute,
} from "../../lib/pwa/registerServiceWorker";

/**
 * Non-intrusive update notification when a new static Service Worker is waiting.
 * Strictly hidden during active exams, live AI interviews, and companion sessions
 * so updates never interrupt or auto-reload a high-stakes session.
 */
export function PwaUpdateToast() {
  const location = useLocation();
  const [updateReady, setUpdateReady] = useState<boolean>(() => Boolean(getWaitingServiceWorker()));
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const onUpdate = () => {
      setUpdateReady(true);
      setDismissed(false);
    };
    window.addEventListener(PWA_UPDATE_EVENT, onUpdate);
    return () => window.removeEventListener(PWA_UPDATE_EVENT, onUpdate);
  }, []);

  const handleRefresh = () => {
    if (!("serviceWorker" in navigator)) {
      window.location.reload();
      return;
    }
    const onControllerChange = () => {
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange, { once: true });
    applyServiceWorkerUpdate();
  };

  if (!updateReady || dismissed || isProtectedPwaRoute(location.pathname)) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="pwa-update-toast"
      className="fixed bottom-4 right-4 z-[55] max-w-sm rounded-2xl border border-[#DBEAFE] bg-white px-4 py-3 shadow-[0_12px_32px_rgba(23,43,77,0.16)] flex items-center gap-3"
    >
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-[#172B4D]">New version available</p>
        <p className="text-[11px] text-[#5B6779]">Refresh when ready to load the latest update.</p>
      </div>
      <button
        type="button"
        onClick={handleRefresh}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#1877F2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#166FE5] transition-colors cursor-pointer"
      >
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Refresh</span>
      </button>
      <button
        type="button"
        aria-label="Dismiss update notification"
        onClick={() => setDismissed(true)}
        className="rounded-lg p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#172B4D] transition-colors cursor-pointer"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
