import { useEffect, useRef } from "react";

export type DotPattern = "arc" | "drift" | "orbit";

export interface AnimatedWhiteDotsProps {
  pattern: DotPattern;
  isHovered?: boolean;
  className?: string;
}

interface WhiteDot {
  x: number;
  y: number;
  r: number;
  speed: number;
  phase: number;
  ampX: number;
  ampY: number;
  baseAlpha: number;
}

/**
 * Lightweight Canvas 2D white-only particle field clipped to its parent card.
 * Respects prefers-reduced-motion and pauses when the document tab is hidden.
 */
export function AnimatedWhiteDots({
  pattern,
  isHovered = false,
  className = "",
}: AnimatedWhiteDotsProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoveredRef = useRef(isHovered);
  hoveredRef.current = isHovered;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    let seed = pattern === "arc" ? 101 : pattern === "drift" ? 211 : 307;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const dots: WhiteDot[] = Array.from({ length: 28 }, () => ({
      x: rnd(),
      y: rnd(),
      r: 1.1 + rnd() * 1.8,
      speed: 0.18 + rnd() * 0.25,
      phase: rnd() * Math.PI * 2,
      ampX: 0.03 + rnd() * 0.05,
      ampY: 0.04 + rnd() * 0.06,
      baseAlpha: 0.18 + rnd() * 0.34,
    }));

    let width = 320;
    let height = 400;
    const resize = () => {
      const parent = canvas.parentElement;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(120, parent?.clientWidth || 320);
      height = Math.max(160, parent?.clientHeight || 400);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    if (canvas.parentElement) ro?.observe(canvas.parentElement);

    const drawFrame = (tSec: number) => {
      ctx.clearRect(0, 0, width, height);
      for (const d of dots) {
        let nx = d.x;
        let ny = d.y;
        const p = tSec * d.speed + d.phase;

        if (pattern === "arc") {
          nx += Math.sin(p) * d.ampX;
          ny += Math.cos(p * 0.7) * d.ampY - ((tSec * 0.018 * d.speed) % 1);
        } else if (pattern === "drift") {
          nx += Math.sin(p * 0.8 + d.y * 3) * d.ampX;
          ny += Math.sin(p * 0.5) * d.ampY * 0.7 - ((tSec * 0.022 * d.speed) % 1);
        } else {
          nx += Math.cos(p * 0.9) * d.ampX * 1.1;
          ny += Math.sin(p * 0.9) * d.ampY * 0.9;
        }

        const wx = ((nx % 1) + 1) % 1;
        const wy = ((ny % 1) + 1) % 1;
        const px = wx * width;
        const py = wy * height;

        // Keep opacity softer in the lower text zone so white typography stays high-contrast
        const textFade = wy > 0.55 ? 0.55 : 1;
        const pulse = 0.65 + 0.35 * Math.sin(tSec * 1.1 + d.phase);
        const alpha = d.baseAlpha * pulse * textFade;

        ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    if (reducedMotion) {
      drawFrame(0);
      return () => {
        ro?.disconnect();
      };
    }

    let rafId = 0;
    let simTime = 0;
    let lastMs = performance.now();
    let hidden = typeof document !== "undefined" ? document.hidden : false;
    let inView = true;

    const shouldRun = () => !hidden && inView;

    const startLoop = () => {
      if (rafId || !shouldRun()) return;
      lastMs = performance.now();
      rafId = requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const onVisibility = () => {
      hidden = document.hidden;
      if (shouldRun()) startLoop();
      else stopLoop();
    };
    document.addEventListener("visibilitychange", onVisibility);

    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              inView = entries[0]?.isIntersecting ?? true;
              if (shouldRun()) startLoop();
              else stopLoop();
            },
            { threshold: 0 },
          )
        : null;
    io?.observe(canvas);

    function tick(nowMs: number) {
      rafId = 0;
      if (!shouldRun()) return;
      const dt = Math.min(0.05, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      const rate = hoveredRef.current ? 1.85 : 1;
      simTime += dt * rate;
      drawFrame(simTime);
      rafId = requestAnimationFrame(tick);
    }
    startLoop();

    return () => {
      stopLoop();
      io?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      ro?.disconnect();
    };
  }, [pattern]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid={`white-dots-${pattern}`}
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
    />
  );
}
