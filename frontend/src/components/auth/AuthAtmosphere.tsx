import { type CSSProperties, useEffect, useRef } from "react";

const STARS = [
  { top: "9%", left: "14%", size: 2, dur: "4.2s", delay: "0.3s" },
  { top: "14%", left: "38%", size: 1.5, dur: "5.4s", delay: "1.1s" },
  { top: "11%", left: "64%", size: 2.5, dur: "3.8s", delay: "0.7s" },
  { top: "18%", left: "82%", size: 2, dur: "4.9s", delay: "1.8s" },
  { top: "24%", left: "24%", size: 1.5, dur: "5.1s", delay: "2.2s" },
  { top: "22%", left: "51%", size: 2.5, dur: "4.0s", delay: "0.5s" },
  { top: "29%", left: "73%", size: 1.5, dur: "5.8s", delay: "1.4s" },
  { top: "33%", left: "91%", size: 2, dur: "4.4s", delay: "0.9s" },
  { top: "37%", left: "11%", size: 1.5, dur: "6.0s", delay: "2.6s" },
  { top: "41%", left: "44%", size: 1.5, dur: "4.7s", delay: "1.7s" },
  { top: "46%", left: "86%", size: 2, dur: "3.9s", delay: "0.2s" },
  { top: "51%", left: "61%", size: 1.5, dur: "5.3s", delay: "2.0s" },
  { top: "55%", left: "19%", size: 2, dur: "4.6s", delay: "1.2s" },
  { top: "58%", left: "34%", size: 1.5, dur: "5.7s", delay: "0.8s" },
  { top: "16%", left: "93%", size: 1.5, dur: "4.3s", delay: "2.4s" },
  { top: "8%", left: "52%", size: 1.5, dur: "5.0s", delay: "1.5s" },
  { top: "62%", left: "47%", size: 1.5, dur: "4.8s", delay: "0.4s" },
  { top: "44%", left: "29%", size: 2, dur: "5.5s", delay: "1.9s" },
];

const SPARKLE_STARS = [
  { top: "13%", left: "76%", size: 14, dur: "4.6s", delay: "0.4s" },
  { top: "28%", left: "59%", size: 10, dur: "5.2s", delay: "1.3s" },
  { top: "21%", left: "88%", size: 12, dur: "4.0s", delay: "2.1s" },
  { top: "43%", left: "71%", size: 11, dur: "5.6s", delay: "0.9s" },
];

function StudentSilhouette() {
  return (
    <svg
      viewBox="0 0 156 126"
      className="w-[132px] h-[106px] sm:w-[148px] sm:h-[118px] select-none"
      aria-hidden="true"
    >
      <defs>
        <filter id="exavya-rim-glow" x="-25%" y="-25%" width="150%" height="150%">
          <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor="#ffffff" floodOpacity="0.42" />
        </filter>
        <linearGradient id="exavya-screen-light" x1="1" y1="0.8" x2="0" y2="0.2">
          <stop offset="0%" stopColor="rgba(255, 255, 255, 0.36)" />
          <stop offset="100%" stopColor="rgba(255, 255, 255, 0)" />
        </linearGradient>
      </defs>

      {/* Soft light glow from laptop screen onto student silhouette */}
      <polygon points="94,96 52,58 52,96" fill="url(#exavya-screen-light)" />

      {/* Student seated at laptop silhouette on horizon line with crisp white rim light */}
      <g filter="url(#exavya-rim-glow)">
        {/* Student head */}
        <circle
          cx="54"
          cy="44"
          r="13.5"
          fill="#0F296B"
          stroke="rgba(255, 255, 255, 0.65)"
          strokeWidth="1.2"
        />

        {/* Student shoulders, back, and arm reaching to laptop */}
        <path
          d="M30 120
             C30 92, 34 72, 46 64
             C52 60, 61 61, 66 67
             L76 84
             L93 92
             C96 93.5, 96 98, 92 98.5
             L72 96
             L64 86
             L64 120 Z"
          fill="#0F296B"
          stroke="rgba(255, 255, 255, 0.65)"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />

        {/* Open laptop screen & base resting flush on the desk */}
        <path
          d="M88 99 L116 99 L125 68 L120 67 L112 95.5 L88 95.5 Z"
          fill="#0F296B"
          stroke="rgba(255, 255, 255, 0.85)"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />

        {/* Grounded study desk / table supporting the laptop */}
        <rect
          x="70"
          y="99"
          width="64"
          height="3.5"
          rx="1.5"
          fill="#0F296B"
          stroke="rgba(255, 255, 255, 0.78)"
          strokeWidth="1.2"
        />
        <path
          d="M78 102.5 L78 120 M126 102.5 L126 120"
          stroke="rgba(255, 255, 255, 0.72)"
          strokeWidth="1.8"
          strokeLinecap="round"
        />

        {/* Floor / horizon baseline */}
        <path
          d="M22 120 L136 120"
          stroke="rgba(255, 255, 255, 0.55)"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

function LighthouseSilhouette() {
  return (
    <svg
      viewBox="0 0 140 132"
      className="w-[122px] h-[116px] sm:w-[136px] sm:h-[128px] select-none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="exavya-beam-grad" x1="1" y1="0.5" x2="0" y2="0.3">
          <stop offset="0%" stopColor="rgba(255, 255, 255, 0.38)" />
          <stop offset="65%" stopColor="rgba(219, 234, 254, 0.14)" />
          <stop offset="100%" stopColor="rgba(255, 255, 255, 0)" />
        </linearGradient>
      </defs>
      {/* Sweeping + cursor-responsive lighthouse beam */}
      <g
        style={{
          transformOrigin: "82px 29.5px",
          transform: "rotate(var(--beam-tilt, 0deg))",
          transition: "transform 280ms ease-out",
        }}
      >
        <polygon
          points="82,29.5 -24,-4 -24,62"
          fill="url(#exavya-beam-grad)"
          className="animate-beacon-sweep"
        />
      </g>
      {/* Lighthouse watchtower silhouette on horizon */}
      <path
        d="M72 18 L82 12 L92 18 L92 24 L72 24 Z
           M75 24 L89 24 L89 35 L75 35 Z
           M71 35 L93 35 L93 39 L71 39 Z
           M74 39 L90 39 L96 126 L68 126 Z"
        fill="#0F296B"
        stroke="rgba(255, 255, 255, 0.65)"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      {/* Lantern core */}
      <circle
        cx="82"
        cy="29.5"
        r="2.7"
        fill="#FFFFFF"
        className="animate-core-pulse"
      />
    </svg>
  );
}

export function AuthAtmosphere({ mode }: { mode: "candidate" | "staff" }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    const handlePointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
      const ny = (e.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
      el.style.setProperty("--eye-x", `${(nx * 2.4).toFixed(2)}px`);
      el.style.setProperty("--eye-y", `${(ny * 1.8).toFixed(2)}px`);
      el.style.setProperty("--beam-tilt", `${(ny * 10 + nx * 6).toFixed(2)}deg`);
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    return () => window.removeEventListener("pointermove", handlePointerMove);
  }, []);

  return (
    <div
      ref={containerRef}
      className="pointer-events-none absolute inset-0 overflow-hidden"
      aria-hidden="true"
    >
      {/* Crisp white + sky-blue spotlight glow behind silhouette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            mode === "staff"
              ? "radial-gradient(circle 48% at 76% 68%, rgba(255, 255, 255, 0.22) 0%, rgba(147, 197, 253, 0.14) 45%, transparent 72%)"
              : "radial-gradient(circle 46% at 76% 69%, rgba(255, 255, 255, 0.24) 0%, rgba(191, 219, 254, 0.16) 44%, transparent 70%)",
        }}
      />

      {/* Twinkling pure white starfield */}
      {STARS.map((star, index) => (
        <span
          key={index}
          className="animate-star-twinkle absolute rounded-full bg-white"
          style={
            {
              top: star.top,
              left: star.left,
              width: `${star.size}px`,
              height: `${star.size}px`,
              boxShadow: star.size >= 2 ? "0 0 6px rgba(255, 255, 255, 0.75)" : undefined,
              "--twinkle-dur": star.dur,
              "--twinkle-delay": star.delay,
            } as CSSProperties
          }
        />
      ))}

      {/* 4-point crisp white sparkle stars */}
      {SPARKLE_STARS.map((sp, index) => (
        <svg
          key={`sp-${index}`}
          viewBox="0 0 24 24"
          className="animate-star-twinkle absolute text-white"
          style={
            {
              top: sp.top,
              left: sp.left,
              width: `${sp.size}px`,
              height: `${sp.size}px`,
              filter: "drop-shadow(0 0 5px rgba(255, 255, 255, 0.7))",
              "--twinkle-dur": sp.dur,
              "--twinkle-delay": sp.delay,
            } as CSSProperties
          }
        >
          <path
            d="M12 0 L14.4 9.6 L24 12 L14.4 14.4 L12 24 L9.6 14.4 L0 12 L9.6 9.6 Z"
            fill="currentColor"
          />
        </svg>
      ))}

      {/* Razor-thin white horizon line (desktop only to prevent overlapping text on compact mobile hero) */}
      <div
        className="hidden lg:block absolute left-0 right-0 bottom-[22%] h-px"
        style={{
          background:
            "linear-gradient(90deg, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0.36) 32%, rgba(255,255,255,0.75) 75%, rgba(255,255,255,0.10) 100%)",
        }}
      />

      {/* Horizon-perched silhouette (desktop only so copy stays legible on mobile) */}
      <div className="hidden lg:block absolute right-[10%] bottom-[22%] translate-y-[4px]">
        {mode === "staff" ? <LighthouseSilhouette /> : <StudentSilhouette />}
      </div>
    </div>
  );
}
