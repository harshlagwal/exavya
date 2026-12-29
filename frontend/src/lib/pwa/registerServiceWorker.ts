const SW_UPDATE_EVENT = "exavya:sw-update-available";

let waitingWorker: ServiceWorker | null = null;

export function getWaitingServiceWorker(): ServiceWorker | null {
  return waitingWorker;
}

export function applyServiceWorkerUpdate(): void {
  if (waitingWorker) {
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
  }
}

export function isProtectedPwaRoute(pathname: string): boolean {
  return (
    pathname.startsWith("/candidate/exam/") ||
    pathname === "/candidate/interview" ||
    pathname.startsWith("/companion/")
  );
}

/**
 * Registers the static-only Service Worker in production builds.
 * Never forces an automatic page reload; instead emits an event so the UI
 * can show a non-intrusive refresh toast outside active exams/interviews.
 */
export function registerServiceWorker(): void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  if (!import.meta.env.PROD) return;

  window.addEventListener("load", () => {
    void navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((registration) => {
        const notifyWaiting = (worker: ServiceWorker | null) => {
          if (!worker) return;
          waitingWorker = worker;
          window.dispatchEvent(new Event(SW_UPDATE_EVENT));
        };

        if (registration.waiting) {
          notifyWaiting(registration.waiting);
        }

        registration.addEventListener("updatefound", () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (installing.state === "installed" && navigator.serviceWorker.controller) {
              notifyWaiting(installing);
            }
          });
        });
      })
      .catch(() => {
        // Non-blocking: SW failure must never break the application.
      });
  });
}

export const PWA_UPDATE_EVENT = SW_UPDATE_EVENT;
