import { useEffect, useRef } from "react";
import { cn } from "../../lib/utils";

export type LiveOrbVariant =
  | "exavya"
  | "blue"
  | "teal"
  | "purple"
  | "custom"
  | (string & {});

export type LiveOrbState = "ready" | "listening" | "speaking" | "thinking" | "reconnecting";

export interface LiveOrbProps {
  className?: string;
  size?: number;
  variant?: LiveOrbVariant;
  color?: string;
  eyeColor?: string;
  colors?: [string, string, string];
  state?: LiveOrbState;
  audioLevel?: number;
  interactive?: boolean;
  blink?: boolean;
  theme?: "light" | "dark" | "auto";
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
  phase: number;
  isTeal: boolean;
}

/** Generate evenly distributed points on a unit sphere (Fibonacci lattice). */
function createFibonacciSphere(count: number): Vec3[] {
  const pts: Vec3[] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    pts.push({
      x: Math.cos(theta) * r,
      y,
      z: Math.sin(theta) * r,
      phase: i * 0.29,
      isTeal: i % 5 === 0,
    });
  }
  return pts;
}

/**
 * Exavya Porcelain Glass + Siri-Fluid 3D Wave Lattice LiveOrb.
 * Pure white frosted sphere with silky harmonic Siri-style light ribbons,
 * razor-sharp 3D depth-sorted Cobalt/Teal/White micro-particles that ripple
 * continuously like sound waves, and luminous outward reflection when speaking.
 */
export function LiveOrb({
  className,
  size = 220,
  state = "ready",
  audioLevel = 0,
  interactive = true,
}: LiveOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<LiveOrbState>(state);
  const audioRef = useRef<number>(audioLevel);
  const interactiveRef = useRef<boolean>(interactive);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  useEffect(() => {
    audioRef.current = Math.max(0, Math.min(1, audioLevel));
  }, [audioLevel]);
  useEffect(() => {
    interactiveRef.current = interactive;
  }, [interactive]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const points = createFibonacciSphere(168);
    const pointer = { tx: 0, ty: 0, x: 0, y: 0 };
    let smoothAudio = 0;
    let phase = 0;
    let lastTs = performance.now();
    let rafId = 0;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const onPointerMove = (e: PointerEvent) => {
      if (!interactiveRef.current) return;
      const rect = canvas.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const nx = (e.clientX - cx) / Math.max(120, window.innerWidth * 0.4);
      const ny = (e.clientY - cy) / Math.max(120, window.innerHeight * 0.4);
      pointer.tx = Math.max(-1, Math.min(1, nx));
      pointer.ty = Math.max(-1, Math.min(1, ny));
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const drawSiriWaveRibbon = (
      cx: number,
      cy: number,
      radius: number,
      wavePhase: number,
      amp: number,
      freq: number,
      stroke: CanvasGradient,
      lineWidth: number,
    ) => {
      const span = radius * 0.92;
      const steps = 64;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const u = (i / steps) * 2 - 1; // -1..1
        // Smooth bell envelope so ends taper gracefully to 0 at bezel edges
        const env = Math.pow(Math.max(0, 1 - u * u), 1.65);
        const yOff =
          Math.sin(u * Math.PI * freq + wavePhase) * amp * env +
          Math.sin(u * Math.PI * (freq * 1.55) - wavePhase * 0.72) * (amp * 0.35) * env;
        const px = cx + u * span;
        const py = cy + yOff;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = "round";
      ctx.stroke();
    };

    const render = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const curState = stateRef.current;
      const isSpeaking = curState === "speaking";
      const isListening = curState === "listening";
      const isThinking = curState === "thinking";
      const isReconnecting = curState === "reconnecting";

      const speed = prefersReduced
        ? 0.25
        : isSpeaking
          ? 2.85
          : isThinking
            ? 2.1
            : isListening
              ? 1.55
              : 0.95;
      phase += dt * speed;

      // Silky harmonic speech envelope
      const syntheticVoice =
        isSpeaking
          ? 0.42 +
            0.26 * Math.abs(Math.sin(phase * 1.65)) +
            0.18 * Math.abs(Math.sin(phase * 2.9 + 0.8))
          : 0;
      const targetAudio = isSpeaking
        ? Math.max(syntheticVoice, audioRef.current)
        : isListening
          ? Math.max(0.16, audioRef.current * 0.95)
          : isThinking
            ? 0.22
            : 0.05;
      smoothAudio += (targetAudio - smoothAudio) * Math.min(1, dt * 8.5);

      pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 5);
      pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 5);

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || size;
      const h = canvas.clientHeight || size;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2;
      const breath = 1 + Math.sin(phase * 0.85) * 0.008 + smoothAudio * 0.025;
      const outerR = Math.min(w, h) * 0.415 * breath;

      // 1. Outward Siri-style concentric reflection rings when speaking/listening
      const ringCount = isSpeaking ? 3 : isListening ? 2 : 1;
      for (let i = 0; i < ringCount; i++) {
        const cycle = ((phase * 0.36 + i / ringCount) % 1 + 1) % 1;
        const ringR = outerR * (1.01 + cycle * (0.14 + smoothAudio * 0.16));
        const ringAlpha = (1 - cycle) * (0.09 + smoothAudio * 0.32);
        ctx.strokeStyle = isReconnecting
          ? `rgba(245, 158, 11, ${ringAlpha.toFixed(3)})`
          : isListening && i % 2 === 1
            ? `rgba(20, 184, 166, ${ringAlpha.toFixed(3)})`
            : `rgba(24, 119, 242, ${ringAlpha.toFixed(3)})`;
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 2. Soft architectural drop shadow
      const shadow = ctx.createRadialGradient(
        cx,
        cy + outerR * 0.05,
        outerR * 0.72,
        cx,
        cy + outerR * 0.05,
        outerR * 1.18,
      );
      shadow.addColorStop(
        0,
        isSpeaking
          ? `rgba(24, 119, 242, ${(0.08 + smoothAudio * 0.14).toFixed(3)})`
          : "rgba(23, 43, 77, 0.06)",
      );
      shadow.addColorStop(1, "rgba(23, 43, 77, 0)");
      ctx.fillStyle = shadow;
      ctx.beginPath();
      ctx.arc(cx, cy + outerR * 0.05, outerR * 1.18, 0, Math.PI * 2);
      ctx.fill();

      // 3. Clip inside crisp frosted porcelain white sphere
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.clip();

      const bg = ctx.createRadialGradient(
        cx - outerR * 0.3,
        cy - outerR * 0.34,
        outerR * 0.06,
        cx,
        cy,
        outerR,
      );
      bg.addColorStop(0, "#FFFFFF");
      bg.addColorStop(0.65, "#F5F8FF");
      bg.addColorStop(1, "#E5EEFF");
      ctx.fillStyle = bg;
      ctx.fillRect(cx - outerR, cy - outerR, outerR * 2, outerR * 2);

      // 4. Sweeping luminous light reflection when speaking
      const sweepX = cx + Math.sin(phase * 0.9) * outerR * 0.55;
      const sweepY = cy + Math.cos(phase * 0.65) * outerR * 0.28;
      const reflect = ctx.createRadialGradient(sweepX, sweepY, 0, sweepX, sweepY, outerR * 0.85);
      reflect.addColorStop(
        0,
        isListening
          ? `rgba(20, 184, 166, ${(0.08 + smoothAudio * 0.18).toFixed(3)})`
          : isReconnecting
            ? `rgba(245, 158, 11, ${(0.08 + smoothAudio * 0.14).toFixed(3)})`
            : `rgba(24, 119, 242, ${(0.07 + smoothAudio * 0.22).toFixed(3)})`,
      );
      reflect.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = reflect;
      ctx.fillRect(cx - outerR, cy - outerR, outerR * 2, outerR * 2);

      // 5. Silky Siri-style harmonic wave ribbons (rendered softly behind front lattice points)
      const waveAmpBase = outerR * (0.045 + smoothAudio * 0.24);
      const makeGrad = (c1: string, c2: string, c3: string) => {
        const g = ctx.createLinearGradient(cx - outerR, cy, cx + outerR, cy);
        g.addColorStop(0, c1);
        g.addColorStop(0.5, c2);
        g.addColorStop(1, c3);
        return g;
      };

      const gBack = makeGrad(
        "rgba(24, 119, 242, 0.0)",
        isReconnecting
          ? `rgba(245, 158, 11, ${(0.22 + smoothAudio * 0.35).toFixed(3)})`
          : `rgba(20, 184, 166, ${(0.18 + smoothAudio * 0.38).toFixed(3)})`,
        "rgba(20, 184, 166, 0.0)",
      );
      const gMid = makeGrad(
        "rgba(56, 189, 248, 0.0)",
        `rgba(24, 119, 242, ${(0.25 + smoothAudio * 0.42).toFixed(3)})`,
        "rgba(24, 119, 242, 0.0)",
      );
      const gFront = makeGrad(
        "rgba(255, 255, 255, 0.0)",
        `rgba(255, 255, 255, ${(0.65 + smoothAudio * 0.3).toFixed(3)})`,
        "rgba(255, 255, 255, 0.0)",
      );

      ctx.save();
      ctx.globalCompositeOperation = "source-over";
      drawSiriWaveRibbon(cx, cy, outerR, phase * 1.15, waveAmpBase * 0.85, 1.85, gBack, 2.6 + smoothAudio * 3.2);
      drawSiriWaveRibbon(cx, cy, outerR, -phase * 0.92 + 1.4, waveAmpBase * 1.12, 2.25, gMid, 2.2 + smoothAudio * 2.8);
      drawSiriWaveRibbon(cx, cy, outerR, phase * 1.45 + 2.6, waveAmpBase * 0.62, 1.5, gFront, 1.8 + smoothAudio * 2.2);
      ctx.restore();

      // 6. Sharp 3D Fibonacci Lattice Dot-Sphere rippling with the wave
      const rotY = phase * 0.48 + pointer.x * 0.52;
      const rotX = 0.24 + Math.sin(phase * 0.32) * 0.14 + pointer.y * 0.4;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);
      const latticeR = outerR * 0.72;

      const projected = points.map((p) => {
        const wave =
          1 +
          Math.sin(p.x * 4.8 + phase * 1.85) * (0.018 + smoothAudio * 0.12) +
          Math.sin(p.y * 5.2 - phase * 2.1 + p.phase) * (0.012 + smoothAudio * 0.095);
        const vx = p.x * wave;
        const vy = p.y * wave;
        const vz = p.z * wave;

        const x1 = vx * cosY - vz * sinY;
        const z1 = vx * sinY + vz * cosY;
        const y2 = vy * cosX - z1 * sinX;
        const z2 = vy * sinX + z1 * cosX;

        const perspective = 2.65 / (2.65 - z2 * 0.62);
        return {
          sx: cx + x1 * latticeR * perspective,
          sy: cy + y2 * latticeR * perspective,
          depth: z2,
          isTeal: p.isTeal,
          scale: perspective,
          glint: Math.max(0, Math.sin(p.x * 4.8 + phase * 1.85)),
        };
      });

      projected.sort((a, b) => a.depth - b.depth);

      for (const pt of projected) {
        const dNorm = (pt.depth + 1) * 0.5;
        const alpha = 0.12 + dNorm * 0.82;
        const dotR = Math.max(
          0.75,
          (0.9 + dNorm * 1.55 + pt.glint * smoothAudio * 0.75) * (outerR / 90) * pt.scale,
        );

        if (isReconnecting) {
          ctx.fillStyle = `rgba(245, 158, 11, ${alpha.toFixed(3)})`;
        } else if (pt.glint > 0.78 && dNorm > 0.6 && isSpeaking) {
          ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, alpha + 0.15).toFixed(3)})`;
        } else if (pt.isTeal && (isListening || isSpeaking)) {
          ctx.fillStyle = `rgba(20, 184, 166, ${alpha.toFixed(3)})`;
        } else if (dNorm > 0.52) {
          ctx.fillStyle = `rgba(24, 119, 242, ${alpha.toFixed(3)})`;
        } else {
          ctx.fillStyle = `rgba(23, 43, 77, ${(alpha * 0.62).toFixed(3)})`;
        }

        ctx.beginPath();
        ctx.arc(pt.sx, pt.sy, dotR, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore(); // end sphere clip

      // 7. Razor-thin luminous glass bezel rim
      ctx.strokeStyle = isSpeaking
        ? `rgba(24, 119, 242, ${(0.3 + smoothAudio * 0.4).toFixed(3)})`
        : isListening
          ? "rgba(20, 184, 166, 0.45)"
          : "rgba(24, 119, 242, 0.22)";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.stroke();

      // 8. Crisp top-left glass specular highlight arc
      ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR - 1.5, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();

      ctx.restore();
      if (!isHidden && isInView) {
        rafId = requestAnimationFrame(render);
      } else {
        rafId = 0;
      }
    };

    let isHidden = typeof document !== "undefined" ? document.hidden : false;
    let isInView = true;

    const startOrbLoop = () => {
      if (rafId || isHidden || !isInView) return;
      lastTs = performance.now();
      rafId = requestAnimationFrame(render);
    };

    const stopOrbLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const onVisibility = () => {
      isHidden = document.hidden;
      if (!isHidden && isInView) startOrbLoop();
      else stopOrbLoop();
    };
    document.addEventListener("visibilitychange", onVisibility);

    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              isInView = entries[0]?.isIntersecting ?? true;
              if (!isHidden && isInView) startOrbLoop();
              else stopOrbLoop();
            },
            { threshold: 0 },
          )
        : null;
    io?.observe(canvas);

    startOrbLoop();
    return () => {
      stopOrbLoop();
      io?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointermove", onPointerMove);
    };
  }, [size]);

  return (
    <div
      data-slot="live-orb"
      role="img"
      aria-label="Exavya AI interviewer orb"
      className={cn("relative shrink-0", className)}
      style={{ width: size, height: size }}
    >
      <canvas ref={canvasRef} className="block size-full" />
    </div>
  );
}
