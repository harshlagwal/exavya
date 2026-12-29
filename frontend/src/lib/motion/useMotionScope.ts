import { useGSAP } from "@gsap/react";
import { type RefObject } from "react";
import { ensureGsapRegistered, gsap, prefersReducedMotion } from "./gsapConfig";

/**
 * React 19-safe GSAP animation hook with automatic gsap.context() cleanup
 * and built-in prefers-reduced-motion bypass.
 */
export function useMotionScope(
  scope: RefObject<HTMLElement | null>,
  setup: (context: { isReduced: boolean }) => void,
  dependencies: unknown[] = [],
): void {
  ensureGsapRegistered();

  useGSAP(
    () => {
      const isReduced = prefersReducedMotion();
      if (isReduced) {
        return;
      }
      setup({ isReduced });
    },
    { scope, dependencies, revertOnUpdate: true },
  );
}

export { gsap };
