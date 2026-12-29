import { useEffect, useState } from "react";

export function ExavyaIntro() {
  const [phase, setPhase] = useState<"playing" | "hiding" | "done">(() => {
    if (typeof window === "undefined") return "done";
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return "done";
    return "playing";
  });

  useEffect(() => {
    if (phase === "done") return;

    if (phase === "playing") {
      const hideTimer = window.setTimeout(() => setPhase("hiding"), 3000);
      return () => window.clearTimeout(hideTimer);
    }

    const doneTimer = window.setTimeout(() => setPhase("done"), 600);
    return () => window.clearTimeout(doneTimer);
  }, [phase]);

  if (phase === "done") return null;

  return (
    <div
      id="introOverlay"
      className={`exavya-intro ${phase === "hiding" ? "is-hidden" : ""}`}
      aria-hidden="true"
    >
      <div className="exavya-intro-lockup">
        <div className="exavya-intro-icon">
          <svg width="72" height="72" viewBox="0 0 32 32" fill="none">
            <rect className="ex-bar ex-bar-1" x="7" y="9" width="14" height="2.6" rx="1.3" />
            <rect className="ex-bar ex-bar-2" x="7" y="14.7" width="18" height="2.6" rx="1.3" />
            <rect className="ex-bar ex-bar-3" x="7" y="20.4" width="11" height="2.6" rx="1.3" />
            <path className="ex-check" d="M20.5 21.7L22.3 23.5L25.8 19.6" />
          </svg>
        </div>
        <div className="exavya-intro-text-mask">
          <span className="exavya-intro-wordmark">exavya</span>
        </div>
      </div>
    </div>
  );
}
