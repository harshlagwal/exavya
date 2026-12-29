import { useEffect, useRef, useState } from "react";

function isReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Lightweight count-up display for dashboard KPI numerals.
 * Animates once on mount / value change using requestAnimationFrame;
 * renders the final value immediately under prefers-reduced-motion.
 */
export function CountUpNumber({
  value,
  suffix = "",
  durationMs = 520,
}: {
  value: number;
  suffix?: string;
  durationMs?: number;
}) {
  const [display, setDisplay] = useState<number>(() => (isReducedMotion() ? value : 0));
  const lastValueRef = useRef<number>(0);

  useEffect(() => {
    if (!Number.isFinite(value)) {
      setDisplay(0);
      return;
    }
    if (isReducedMotion() || typeof requestAnimationFrame === "undefined") {
      setDisplay(value);
      lastValueRef.current = value;
      return;
    }

    const startVal = lastValueRef.current;
    const delta = value - startVal;
    if (delta === 0) {
      setDisplay(value);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3); // power3.out
      setDisplay(Math.round(startVal + delta * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        lastValueRef.current = value;
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [value, durationMs]);

  return (
    <>
      {display}
      {suffix}
    </>
  );
}
