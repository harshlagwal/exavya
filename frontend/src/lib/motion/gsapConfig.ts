import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

let registered = false;

export function ensureGsapRegistered(): void {
  if (
    registered ||
    typeof window === "undefined" ||
    typeof requestAnimationFrame === "undefined" ||
    /jsdom/i.test(window.navigator?.userAgent ?? "")
  ) {
    return;
  }
  gsap.registerPlugin(ScrollTrigger);
  registered = true;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export const EXAVYA_MOTION = {
  ease: "power3.out",
  easeSubtle: "power2.out",
  desktop: {
    duration: 0.55,
    y: 18,
    stagger: 0.06,
  },
  mobile: {
    duration: 0.36,
    y: 10,
    stagger: 0.04,
  },
} as const;

export { gsap, ScrollTrigger };
