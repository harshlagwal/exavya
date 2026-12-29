import Lenis from "lenis";
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { useLocation } from "react-router-dom";
import { ScrollTrigger, ensureGsapRegistered, gsap, prefersReducedMotion } from "./gsapConfig";

interface SmoothScrollContextValue {
  scrollToTarget: (target: string | HTMLElement | number, options?: { offset?: number; immediate?: boolean }) => void;
}

const SmoothScrollContext = createContext<SmoothScrollContextValue>({
  scrollToTarget: (target, options) => {
    if (typeof window === "undefined") return;
    const behavior: ScrollBehavior = options?.immediate || prefersReducedMotion() ? "auto" : "smooth";
    if (typeof target === "number") {
      window.scrollTo({ top: target, behavior });
      return;
    }
    const el = typeof target === "string" ? document.getElementById(target) : target;
    el?.scrollIntoView({ behavior, block: "start" });
  },
});

export function useSmoothScroll(): SmoothScrollContextValue {
  return useContext(SmoothScrollContext);
}

/**
 * Lenis smooth scrolling scoped strictly to PublicLayout (document-level scroll).
 * - Uses autoRaf: false driven by GSAP ticker.
 * - Uses lerp only (no conflicting duration).
 * - Keeps syncTouch: false to preserve native iOS/Android touch inertia.
 * - Never mounted inside portals, active exams, live interviews, or companion routes.
 */
export function SmoothScrollProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof ResizeObserver === "undefined" ||
      prefersReducedMotion()
    ) {
      lenisRef.current = null;
      return;
    }

    ensureGsapRegistered();

    const lenis = new Lenis({
      autoRaf: false,
      lerp: 0.1,
      smoothWheel: true,
      syncTouch: false,
    });
    lenisRef.current = lenis;

    const onScroll = () => {
      ScrollTrigger.update();
    };
    lenis.on("scroll", onScroll);

    const tick = (timeSeconds: number) => {
      lenis.raf(timeSeconds * 1000);
    };
    gsap.ticker.add(tick);

    return () => {
      lenis.off("scroll", onScroll);
      gsap.ticker.remove(tick);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (lenisRef.current) {
      lenisRef.current.scrollTo(0, { immediate: true });
      ScrollTrigger.refresh();
    }
  }, [location.pathname]);

  const scrollToTarget = useCallback(
    (target: string | HTMLElement | number, options?: { offset?: number; immediate?: boolean }) => {
      const lenis = lenisRef.current;
      const offset = options?.offset ?? -72;
      const immediate = options?.immediate ?? false;

      if (typeof target === "number") {
        if (lenis) {
          lenis.scrollTo(target, { immediate });
        } else {
          window.scrollTo({ top: target, behavior: immediate || prefersReducedMotion() ? "auto" : "smooth" });
        }
        return;
      }

      const el = typeof target === "string" ? document.getElementById(target) : target;
      if (!el) return;

      if (lenis) {
        lenis.scrollTo(el, { offset, immediate });
      } else {
        el.scrollIntoView({
          behavior: immediate || prefersReducedMotion() ? "auto" : "smooth",
          block: "start",
        });
      }
    },
    [],
  );

  const value = useMemo(() => ({ scrollToTarget }), [scrollToTarget]);

  return (
    <SmoothScrollContext.Provider value={value}>{children}</SmoothScrollContext.Provider>
  );
}
