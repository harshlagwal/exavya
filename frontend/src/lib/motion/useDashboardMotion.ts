import { type RefObject, useEffect } from "react";

function isReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Lightweight, mount-only GSAP entrance choreography for Candidate and Staff dashboards.
 * Dynamically imports `gsap` (without `lenis` or `gsapConfig`) so protected exam/interview/companion routes
 * never load motion libraries on initial entry.
 * Always clears inline transform/opacity and safely bypasses under prefers-reduced-motion.
 */
export function useDashboardMotion(
  scopeRef: RefObject<HTMLElement | null>,
  selectors: {
    header?: string;
    hero?: string;
    kpis?: string;
    cards?: string;
    rows?: string;
  },
): void {
  useEffect(() => {
    const scope = scopeRef.current;
    if (!scope || typeof requestAnimationFrame === "undefined" || isReducedMotion()) return;

    let cancelled = false;
    let ctx: { revert: () => void } | null = null;

    void import("gsap").then(({ default: gsap }) => {
      if (cancelled || !scopeRef.current) return;

      const isMobile =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(max-width: 767px)").matches;
      const isTablet =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(min-width: 768px) and (max-width: 1023px)").matches;

      const yDist = isMobile ? 8 : isTablet ? 12 : 16;
      const duration = isMobile ? 0.3 : 0.45;
      const stagger = isMobile ? 0.03 : 0.05;

      ctx = gsap.context(() => {
        if (selectors.header) {
          gsap.from(selectors.header, {
            y: yDist * 0.6,
            opacity: 0,
            duration: duration * 0.85,
            ease: "power3.out",
            clearProps: "transform,opacity",
          });
        }
        if (selectors.hero) {
          gsap.from(selectors.hero, {
            y: yDist,
            opacity: 0,
            duration,
            delay: 0.04,
            ease: "power3.out",
            clearProps: "transform,opacity",
          });
        }
        if (selectors.kpis) {
          gsap.from(selectors.kpis, {
            y: yDist,
            opacity: 0,
            duration,
            stagger,
            delay: 0.06,
            ease: "power3.out",
            clearProps: "transform,opacity",
          });
        }
        if (selectors.cards) {
          gsap.from(selectors.cards, {
            y: yDist,
            opacity: 0,
            duration,
            stagger: stagger * 1.2,
            delay: 0.1,
            ease: "power3.out",
            clearProps: "transform,opacity",
          });
        }
        if (selectors.rows) {
          gsap.from(selectors.rows, {
            y: 6,
            opacity: 0,
            duration: 0.32,
            stagger: 0.025,
            delay: 0.12,
            ease: "power2.out",
            clearProps: "transform,opacity",
          });
        }
      }, scope);
    });

    return () => {
      cancelled = true;
      ctx?.revert();
    };
  }, [scopeRef, selectors.cards, selectors.header, selectors.hero, selectors.kpis, selectors.rows]);
}
